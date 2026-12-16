import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { FileRevision, ProjectFile, ProjectFileSummary } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import {
  CodeIcon,
  FileIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon
} from './icons';

interface FileWorkspaceProps {
  projectId: string;
}

export function FileWorkspace({ projectId }: FileWorkspaceProps) {
  const { push } = useToast();
  const [files, setFiles] = useState<ProjectFileSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [file, setFile] = useState<ProjectFile | null>(null);
  const [draft, setDraft] = useState('');
  const [revisions, setRevisions] = useState<FileRevision[]>([]);
  const [loadingFile, setLoadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newPath, setNewPath] = useState('');
  const [newContent, setNewContent] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [deleting, setDeleting] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadFiles = useCallback(async () => {
    const data = await api.listFiles(projectId);
    setFiles(data.files);
    return data.files;
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;

    api
      .listFiles(projectId)
      .then((data) => {
        if (cancelled) return;
        setFiles(data.files);
        setSelectedId((current) => current ?? data.files[0]?.id ?? null);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError));
      });

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    if (!selectedId) {
      setFile(null);
      setDraft('');
      setRevisions([]);
      return;
    }

    let cancelled = false;
    setLoadingFile(true);
    setError(null);

    Promise.all([
      api.getFile(projectId, selectedId),
      api.listRevisions(projectId, selectedId)
    ])
      .then(([fileData, revisionData]) => {
        if (cancelled) return;
        setFile(fileData.file);
        setDraft(fileData.file.content);
        setRevisions(revisionData.revisions);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, selectedId]);

  const dirty = file !== null && draft !== file.content;

  const handleSave = async () => {
    if (!file || !dirty) return;

    setSaving(true);
    setError(null);

    try {
      const updated = await api.updateFile(projectId, file.id, draft);
      setFile(updated.file);
      setDraft(updated.file.content);
      push('success', `${file.path} salvo.`);
      await loadFiles();
      const revisionData = await api.listRevisions(projectId, file.id);
      setRevisions(revisionData.revisions);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setCreateError(null);

    try {
      const created = await api.createFile(projectId, {
        path: newPath.trim(),
        content: newContent
      });
      await loadFiles();
      setSelectedId(created.file.id);
      setCreateOpen(false);
      setNewPath('');
      setNewContent('');
      push('success', `${created.file.path} criado.`);
    } catch (createFailure) {
      setCreateError(errorMessage(createFailure));
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!file) return;
    setDeleteBusy(true);
    setError(null);

    try {
      await api.deleteFile(projectId, file.id);
      const remaining = (await loadFiles()).filter((entry) => entry.id !== file.id);
      setSelectedId(remaining[0]?.id ?? null);
      setFile(null);
      setDraft('');
      setRevisions([]);
      setDeleting(false);
      push('success', `${file.path} excluído.`);
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      setDeleteBusy(false);
    }
  };

  if (files === null) {
    return (
      <div className="boot-inline">
        <span className="spinner" aria-hidden="true" />
        <span>Carregando arquivos…</span>
      </div>
    );
  }

  return (
    <div className="file-workspace">
      <aside className="file-list" aria-label="Arquivos do projeto">
        <div className="file-list-head">
          <div>
            <strong>Arquivos</strong>
            <span>{files.length} no workspace</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setCreateOpen(true)}
            aria-label="Criar arquivo"
            title="Criar arquivo"
          >
            <PlusIcon width={15} height={15} />
          </button>
        </div>

        {files.length === 0 ? (
          <p className="file-list-empty">
            Nenhum arquivo. Crie o primeiro ou peça à IA uma proposta.
          </p>
        ) : (
          <ul>
            {files.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`file-row${entry.id === selectedId ? ' is-active' : ''}`}
                  onClick={() => setSelectedId(entry.id)}
                >
                  <FileIcon width={15} height={15} />
                  <span className="file-row-name">{entry.path}</span>
                  <span className="file-row-size">{entry.bytes} B</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <div className="file-editor">
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {!selectedId || !file ? (
          <div className="proposal-empty">
            <span className="empty-icon">
              <CodeIcon width={20} height={20} />
            </span>
            <h4>Editor de arquivos</h4>
            <p>
              Selecione um arquivo à esquerda ou crie um novo. O conteúdo fica no
              banco do projeto, isolado por usuário.
            </p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCreateOpen(true)}
            >
              <PlusIcon width={14} height={14} />
              Novo arquivo
            </button>
          </div>
        ) : (
          <>
            <div className="file-editor-head">
              <div>
                <div className="file-editor-title">
                  <code>{file.path}</code>
                  {dirty && <span className="badge badge-warn">Não salvo</span>}
                </div>
                <span className="file-editor-meta">
                  {new Blob([draft]).size} bytes · atualizado {timeAgo(file.updatedAt)}
                </span>
              </div>
              <div className="file-editor-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setDraft(file.content)}
                  disabled={!dirty || saving}
                >
                  Reverter
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleSave}
                  disabled={!dirty || saving}
                >
                  {saving ? 'Salvando…' : 'Salvar'}
                </button>
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  onClick={() => setDeleting(true)}
                  disabled={saving}
                >
                  <TrashIcon width={14} height={14} />
                  Excluir
                </button>
              </div>
            </div>

            {loadingFile ? (
              <div className="boot-inline">
                <span className="spinner" aria-hidden="true" />
                <span>Abrindo…</span>
              </div>
            ) : (
              <textarea
                className="code-editor"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                spellCheck={false}
                aria-label={`Conteúdo de ${file.path}`}
              />
            )}

            <div className="revision-block">
              <div className="revision-head">
                <PencilIcon width={14} height={14} />
                <strong>Revisões</strong>
                <span>{revisions.length} registradas</span>
              </div>
              {revisions.length === 0 ? (
                <p className="revision-empty">Nenhuma revisão ainda.</p>
              ) : (
                <ul className="revision-list">
                  {revisions.slice(0, 8).map((revision) => (
                    <li key={revision.id}>
                      <span className={`badge revision-${revision.reason}`}>
                        {revision.reason === 'manual'
                          ? 'Manual'
                          : revision.reason === 'proposal'
                            ? 'IA aprovada'
                            : 'Rollback'}
                      </span>
                      <span>{timeAgo(revision.createdAt)}</span>
                      <span className="revision-hash">
                        {revision.contentHash.slice(0, 10)}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setDraft(revision.content);
                          push(
                            'info',
                            'Revisão carregada no editor. Clique em Salvar para restaurar.'
                          );
                        }}
                      >
                        Restaurar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>

      <Modal
        open={createOpen}
        title="Novo arquivo"
        description="Caminhos são relativos ao projeto e não podem sair da raiz."
        onClose={() => {
          setCreateOpen(false);
          setCreateError(null);
        }}
      >
        <form className="form" onSubmit={handleCreate}>
          <div className="field">
            <label htmlFor="new-file-path">Caminho</label>
            <input
              id="new-file-path"
              className="input"
              value={newPath}
              onChange={(event) => setNewPath(event.target.value)}
              placeholder="src/componente.tsx"
              maxLength={200}
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="new-file-content">Conteúdo inicial</label>
            <textarea
              id="new-file-content"
              className="input textarea code-textarea"
              value={newContent}
              onChange={(event) => setNewContent(event.target.value)}
              rows={8}
              spellCheck={false}
              placeholder="// comece aqui"
            />
          </div>
          {createError && (
            <p className="form-error" role="alert">
              {createError}
            </p>
          )}
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={creating || !newPath.trim()}
            >
              {creating ? 'Criando…' : 'Criar arquivo'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting}
        title="Excluir arquivo"
        message={`Excluir “${file?.path ?? ''}”? A revisão anterior permanece no histórico, mas o arquivo sai do workspace.`}
        busy={deleteBusy}
        onCancel={() => setDeleting(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

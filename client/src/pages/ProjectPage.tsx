import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChatPanel } from '../components/ChatPanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { FileWorkspace } from '../components/FileWorkspace';
import { ProjectFormModal } from '../components/ProjectFormModal';
import { ProposalsPanel } from '../components/ProposalsPanel';
import {
  ArrowRightIcon,
  CodeIcon,
  FolderIcon,
  PencilIcon,
  ShieldIcon,
  SparklesIcon,
  TrashIcon
} from '../components/icons';
import { useProjects } from '../context/ProjectsContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api, errorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Project, ProjectInput } from '../types';

type WorkspaceTab = 'chat' | 'files' | 'proposals';

const TABS: Array<{ id: WorkspaceTab; label: string; icon: ReactNode }> = [
  { id: 'chat', label: 'Xpandz AI', icon: <SparklesIcon width={15} height={15} /> },
  { id: 'files', label: 'Arquivos', icon: <CodeIcon width={15} height={15} /> },
  { id: 'proposals', label: 'Propostas', icon: <ShieldIcon width={15} height={15} /> }
];

export function ProjectPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { updateProject, deleteProject } = useProjects();
  const { push } = useToast();

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [tab, setTab] = useState<WorkspaceTab>('chat');
  const [proposalRefresh, setProposalRefresh] = useState(0);
  const [pendingProposals, setPendingProposals] = useState(0);

  useEffect(() => {
    if (!projectId) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getProject(projectId)
      .then((data) => {
        if (!cancelled) setProject(data.project);
      })
      .catch((loadError) => {
        if (cancelled) return;
        setError(
          loadError instanceof ApiError && loadError.status === 404
            ? 'Projeto não encontrado.'
            : errorMessage(loadError)
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const loadPendingProposals = useCallback(() => {
    if (!projectId) return;

    api
      .listProposals({ projectId, status: 'pending' })
      .then((data) => setPendingProposals(data.proposals.length))
      .catch(() => undefined);
  }, [projectId]);

  useEffect(() => {
    loadPendingProposals();
  }, [loadPendingProposals, proposalRefresh]);

  if (loading) {
    return (
      <div className="page-inner">
        <div className="boot-inline">
          <span className="spinner" aria-hidden="true" />
          <span>Carregando projeto…</span>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="page-inner">
        <EmptyState
          icon={<FolderIcon width={22} height={22} />}
          title="Projeto indisponível"
          description={error ?? 'Projeto não encontrado.'}
          action={
            <Link to="/projects" className="btn btn-secondary">
              Voltar aos projetos
            </Link>
          }
        />
      </div>
    );
  }

  const handleEdit = async (input: ProjectInput) => {
    const updated = await updateProject(project.id, input);
    setProject(updated);
    push('success', 'Projeto atualizado.');
    setEditing(false);
  };

  const handleDelete = async () => {
    setRemoving(true);

    try {
      await deleteProject(project.id);
      push('success', 'Projeto excluído.');
      navigate('/projects', { replace: true });
    } catch (deleteError) {
      push('error', errorMessage(deleteError));
    } finally {
      setRemoving(false);
    }
  };

  const current = project;

  const handleProposalHandled = () => {
    setProposalRefresh((value) => value + 1);
  };

  return (
    <div className="page-inner">
      <Link to="/projects" className="back-link">
        <ArrowRightIcon width={14} height={14} className="back-icon" />
        Projetos
      </Link>

      <header className="page-head page-head-row">
        <div className="project-head-main">
          <span className="project-mark project-mark-lg" aria-hidden="true">
            {current.name.trim().charAt(0).toUpperCase() || 'P'}
          </span>
          <div>
            <h1 className="page-title">{current.name}</h1>
            <p className="page-subtitle">
              {current.description || 'Sem descrição.'}
            </p>
            <span className="page-meta">
              Criado em {formatDate(current.createdAt)}
            </span>
          </div>
        </div>

        <div className="head-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setEditing(true)}
          >
            <PencilIcon width={15} height={15} />
            Editar
          </button>
          <button
            type="button"
            className="btn btn-danger-ghost"
            onClick={() => setDeleting(true)}
          >
            <TrashIcon width={15} height={15} />
            Excluir
          </button>
        </div>
      </header>

      <section className="workspace">
        <div className="workspace-head">
          <div>
            <h2>Workspace do projeto</h2>
            <p>
              Converse com a Xpandz AI, edite arquivos e aprove cada mudança antes
              de ela ser aplicada.
            </p>
          </div>
          <span className="badge badge-admin">Passo 2</span>
        </div>

        <div className="tab-bar" role="tablist" aria-label="Áreas do workspace">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              className={`tab-btn${tab === entry.id ? ' is-active' : ''}`}
              onClick={() => setTab(entry.id)}
            >
              {entry.icon}
              {entry.label}
              {entry.id === 'proposals' && pendingProposals > 0 && (
                <span className="tab-count">{pendingProposals}</span>
              )}
            </button>
          ))}
        </div>

        {tab === 'chat' && (
          <ChatPanel
            projectId={current.id}
            onProposalHandled={handleProposalHandled}
          />
        )}

        {tab === 'files' && <FileWorkspace projectId={current.id} />}

        {tab === 'proposals' && (
          <ProposalsPanel
            projectId={current.id}
            refreshKey={proposalRefresh}
            onChanged={loadPendingProposals}
          />
        )}
      </section>

      <section className="safety-card">
        <div className="safety-card-head">
          <span className="feature-icon">
            <ShieldIcon width={18} height={18} />
          </span>
          <div>
            <h2>Controle humano em primeiro lugar</h2>
            <p>A IA propõe; o backend valida; você decide.</p>
          </div>
        </div>
        <ol className="safety-steps">
          <li>
            <strong>1. Proposta</strong>
            <span>A IA só escreve em um bloco de proposta revisável.</span>
          </li>
          <li>
            <strong>2. Validação</strong>
            <span>
              Caminhos, permissões e arquivos atuais são checados no servidor.
            </span>
          </li>
          <li>
            <strong>3. Aprovação</strong>
            <span>
              Nada é gravado sem o seu clique — operações destrutivas pedem frase
              extra.
            </span>
          </li>
        </ol>
      </section>

      <ProjectFormModal
        open={editing}
        mode="edit"
        initial={{ name: current.name, description: current.description }}
        onClose={() => setEditing(false)}
        onSubmit={handleEdit}
      />

      <ConfirmDialog
        open={deleting}
        title="Excluir projeto"
        message={`Tem certeza que deseja excluir “${current.name}”? Arquivos, conversas e propostas deste projeto também serão removidos.`}
        busy={removing}
        onCancel={() => setDeleting(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

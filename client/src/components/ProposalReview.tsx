import { useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { diffStats, lineDiff } from '../lib/diff';
import { formatDate } from '../lib/format';
import type { AiProposal, ProposalOperation } from '../types';
import { Modal } from './Modal';
import { AlertIcon, CheckIcon, InfoIcon, ShieldIcon, XIcon } from './icons';

interface ProposalReviewProps {
  proposal: AiProposal;
  onClose: () => void;
  onApplied: (filesChanged: string[]) => void;
  onRejected: () => void;
}

const OPERATION_LABEL: Record<ProposalOperation['type'], string> = {
  create: 'Criar',
  update: 'Atualizar',
  delete: 'Excluir'
};

function OperationReview({
  operation,
  current
}: {
  operation: ProposalOperation;
  current: string | null;
}) {
  const lines = useMemo(() => {
    if (operation.type === 'create') {
      return lineDiff('', operation.content ?? '');
    }
    if (operation.type === 'delete') {
      return lineDiff(current ?? '', '');
    }
    return lineDiff(current ?? '', operation.content ?? '');
  }, [operation, current]);

  const stats = diffStats(lines);

  return (
    <article className="operation-card">
      <header className="operation-head">
        <span className={`badge operation-${operation.type}`}>
          {OPERATION_LABEL[operation.type]}
        </span>
        <code>{operation.path}</code>
        <span className="operation-stats">
          <span className="diff-add-text">+{stats.added}</span>
          <span className="diff-del-text">−{stats.removed}</span>
        </span>
      </header>

      {operation.type !== 'create' && current === null && (
        <p className="operation-missing">
          O conteúdo atual não pôde ser carregado; revise com atenção.
        </p>
      )}

      <div className="diff-view" role="region" aria-label={`Diferença de ${operation.path}`}>
        {lines.length === 0 ? (
          <p className="diff-empty">Sem alterações de conteúdo.</p>
        ) : (
          lines.map((line, index) => (
            <div
              key={`${index}-${line.kind}`}
              className={`diff-line diff-${line.kind}`}
            >
              <span className="diff-number">{line.oldNumber ?? ''}</span>
              <span className="diff-number">{line.newNumber ?? ''}</span>
              <span className="diff-sign">
                {line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' '}
              </span>
              <span className="diff-text">{line.text || ' '}</span>
            </div>
          ))
        )}
      </div>
    </article>
  );
}

export function ProposalReview({
  proposal,
  onClose,
  onApplied,
  onRejected
}: ProposalReviewProps) {
  const [current, setCurrent] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadWarning, setLoadWarning] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadCurrentContent() {
      setLoading(true);
      setLoadWarning(null);

      try {
        const { files } = await api.listFiles(proposal.projectId);
        const byPath = new Map(files.map((file) => [file.path, file]));

        const entries = await Promise.all(
          proposal.operations.map(async (operation) => {
            const summary = byPath.get(operation.path);
            if (!summary) return [operation.path, null] as const;

            try {
              const { file } = await api.getFile(proposal.projectId, summary.id);
              return [operation.path, file.content] as const;
            } catch {
              return [operation.path, null] as const;
            }
          })
        );

        if (!cancelled) {
          setCurrent(Object.fromEntries(entries));
        }
      } catch (loadError) {
        if (!cancelled) {
          setLoadWarning(
            `Não foi possível carregar o conteúdo atual: ${errorMessage(loadError)}`
          );
          setCurrent({});
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadCurrentContent();

    return () => {
      cancelled = true;
    };
  }, [proposal]);

  const phraseOk =
    !proposal.requiresStrongApproval ||
    confirmation.trim().toUpperCase() === proposal.approvalPhrase;

  const handleApprove = async () => {
    if (!phraseOk) return;

    setBusy('approve');
    setError(null);

    try {
      const result = await api.approveProposal(proposal.id, {
        operationsHash: proposal.operationsHash,
        ...(proposal.requiresStrongApproval
          ? { confirmation: confirmation.trim().toUpperCase() }
          : {})
      });
      onApplied(result.filesChanged);
    } catch (approveError) {
      setError(errorMessage(approveError));
    } finally {
      setBusy(null);
    }
  };

  const handleReject = async () => {
    setBusy('reject');
    setError(null);

    try {
      await api.rejectProposal(proposal.id);
      onRejected();
    } catch (rejectError) {
      setError(errorMessage(rejectError));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open
      wide
      title="Revisar proposta"
      description="Nada é gravado até você aprovar. A IA não pode aprovar as próprias mudanças."
      onClose={onClose}
    >
      <div className="proposal-review">
        <div className="proposal-summary">
          <div>
            <span className="eyebrow">Resumo da IA</span>
            <h3>{proposal.summary}</h3>
          </div>
          <div className="proposal-facts">
            <span>
              <InfoIcon width={13} height={13} />
              Expira em {formatDate(proposal.expiresAt)}
            </span>
            <span>
              <ShieldIcon width={13} height={13} />
              {proposal.operations.length} operação(ões)
            </span>
          </div>
        </div>

        {loadWarning && <p className="form-error">{loadWarning}</p>}

        <div className="operation-list">
          {proposal.operations.map((operation) => (
            <OperationReview
              key={`${operation.type}-${operation.path}`}
              operation={operation}
              current={
                loading ? null : (current[operation.path] ?? null)
              }
            />
          ))}
        </div>

        {proposal.requiresStrongApproval && (
          <div className="strong-approval">
            <div className="strong-approval-head">
              <AlertIcon width={17} height={17} />
              <div>
                <strong>Confirmação reforçada necessária</strong>
                <p>
                  Exclusões, mudanças em dependências e arquivos de CI exigem a
                  frase abaixo. Digite exatamente:
                </p>
              </div>
            </div>
            <code className="approval-phrase">{proposal.approvalPhrase}</code>
            <input
              className="input"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              placeholder={proposal.approvalPhrase}
              aria-label="Frase de confirmação"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="proposal-foot">
          <p className="panel-footnote">
            Os testes não são executados no servidor: o Passo 2 não possui sandbox
            isolado. Cada aplicação gera revisões por arquivo.
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleReject}
              disabled={busy !== null}
            >
              <XIcon width={15} height={15} />
              {busy === 'reject' ? 'Rejeitando…' : 'Rejeitar'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleApprove}
              disabled={busy !== null || !phraseOk || loading}
            >
              <CheckIcon width={15} height={15} />
              {busy === 'approve' ? 'Aplicando…' : 'Aprovar e aplicar'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

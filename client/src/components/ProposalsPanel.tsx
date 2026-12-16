import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { AiProposal, ProposalStatus, ProposalSummary } from '../types';
import { ProposalReview } from './ProposalReview';
import { ArrowRightIcon, CheckIcon, InfoIcon, XIcon } from './icons';

interface ProposalsPanelProps {
  projectId: string;
  refreshKey?: number;
  onChanged?: () => void;
}

const STATUS_LABEL: Record<ProposalStatus, string> = {
  pending: 'Pendente',
  applied: 'Aplicada',
  rejected: 'Rejeitada',
  expired: 'Expirada',
  failed: 'Falhou'
};

export function ProposalsPanel({
  projectId,
  refreshKey = 0,
  onChanged
}: ProposalsPanelProps) {
  const { push } = useToast();
  const [proposals, setProposals] = useState<ProposalSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<AiProposal | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const load = useCallback(() => {
    let cancelled = false;

    api
      .listProposals({ projectId })
      .then((data) => {
        if (!cancelled) setProposals(data.proposals);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError));
      });

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => load(), [load, refreshKey]);

  const openProposal = async (proposalId: string) => {
    setLoadingId(proposalId);
    setError(null);

    try {
      const { proposal } = await api.getProposal(proposalId);
      setReviewing(proposal);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoadingId(null);
    }
  };

  if (proposals === null) {
    return (
      <div className="boot-inline">
        <span className="spinner" aria-hidden="true" />
        <span>Carregando propostas…</span>
      </div>
    );
  }

  if (proposals.length === 0) {
    return (
      <div className="proposal-empty">
        <span className="empty-icon">
          <CheckIcon width={20} height={20} />
        </span>
        <h4>Nenhuma proposta ainda</h4>
        <p>
          Quando a IA sugerir alterações em arquivos, elas aparecerão aqui para
          revisão antes de qualquer gravação.
        </p>
      </div>
    );
  }

  return (
    <div className="proposal-list">
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {proposals.map((proposal) => (
        <article key={proposal.id} className="proposal-row">
          <div className="proposal-row-main">
            <div className="proposal-row-head">
              <span className={`badge proposal-status-${proposal.status}`}>
                {STATUS_LABEL[proposal.status]}
              </span>
              {proposal.requiresStrongApproval && (
                <span className="badge badge-warn">Confirmação reforçada</span>
              )}
              <span className="proposal-time">{timeAgo(proposal.createdAt)}</span>
            </div>
            <strong>{proposal.summary}</strong>
            <div className="proposal-paths">
              {proposal.paths.map((path) => (
                <code key={path}>{path}</code>
              ))}
            </div>
          </div>

          {proposal.status === 'pending' ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => openProposal(proposal.id)}
              disabled={loadingId === proposal.id}
            >
              {loadingId === proposal.id ? 'Abrindo…' : 'Revisar'}
              <ArrowRightIcon width={14} height={14} />
            </button>
          ) : (
            <span className="proposal-decision">
              <InfoIcon width={14} height={14} />
              {proposal.decidedAt ? timeAgo(proposal.decidedAt) : 'sem decisão'}
            </span>
          )}
        </article>
      ))}

      {reviewing && (
        <ProposalReview
          proposal={reviewing}
          onClose={() => setReviewing(null)}
          onApplied={() => {
            setReviewing(null);
            load();
            onChanged?.();
            push('success', 'Proposta aplicada e revisões registradas.');
          }}
          onRejected={() => {
            setReviewing(null);
            load();
            onChanged?.();
            push('success', 'Proposta rejeitada.');
          }}
        />
      )}

      <p className="panel-footnote">
        <XIcon width={12} height={12} /> Propostas expiram automaticamente e não
        podem ser reutilizadas depois de aplicadas ou rejeitadas.
      </p>
    </div>
  );
}

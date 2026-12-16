import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { AiAuditEntry, AiOperation } from '../types';
import { AlertIcon, CheckIcon, InfoIcon, ShieldIcon } from './icons';

type AdminAiStatus = Awaited<ReturnType<typeof api.adminAiStatus>>;

export function AdminAiPanel() {
  const { push } = useToast();
  const [status, setStatus] = useState<AdminAiStatus | null>(null);
  const [operations, setOperations] = useState<AiOperation[]>([]);
  const [audit, setAudit] = useState<AiAuditEntry[]>([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'stop' | 'resume' | 'refresh' | null>(null);

  const load = useCallback(async () => {
    setBusy('refresh');
    setError(null);

    try {
      const [statusData, operationsData, auditData] = await Promise.all([
        api.adminAiStatus(),
        api.listAiOperations(),
        api.listAiAudit(25)
      ]);
      setStatus(statusData);
      setOperations(operationsData.operations);
      setAudit(auditData.audit);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStop = async () => {
    if (reason.trim().length < 3) {
      setError('Informe um motivo com pelo menos 3 caracteres.');
      return;
    }

    setBusy('stop');
    setError(null);

    try {
      await api.stopAi(reason.trim());
      setReason('');
      push('success', 'IA interrompida. Novas chamadas foram bloqueadas.');
      await load();
    } catch (stopError) {
      setError(errorMessage(stopError));
    } finally {
      setBusy(null);
    }
  };

  const handleResume = async () => {
    setBusy('resume');
    setError(null);

    try {
      await api.resumeAi();
      push('success', 'IA reativada.');
      await load();
    } catch (resumeError) {
      setError(errorMessage(resumeError));
    } finally {
      setBusy(null);
    }
  };

  const usage = status?.usage;
  const usagePercent = usage
    ? Math.min(100, Math.round((usage.dailyTokens / usage.dailyLimit) * 100))
    : 0;

  return (
    <section className="panel panel-admin admin-ai">
      <div className="panel-head panel-head-row">
        <div>
          <h2>
            <ShieldIcon width={16} height={16} />
            Controle da Xpandz AI
          </h2>
          <p>
            Parada de emergência, consumo e auditoria. Ações valem para todos os
            processos conectados ao mesmo banco.
          </p>
        </div>
        <div className="head-actions">
          <span
            className={`badge ${
              status?.emergency.enabled === false ? 'badge-danger' : 'badge-ok'
            }`}
          >
            {status === null
              ? 'Carregando'
              : status.emergency.enabled
                ? 'IA ativa'
                : 'IA parada'}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void load()}
            disabled={busy !== null}
          >
            {busy === 'refresh' ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {status === null ? (
        <div className="boot-inline">
          <span className="spinner" aria-hidden="true" />
          <span>Carregando status da IA…</span>
        </div>
      ) : (
        <>
          {!status.emergency.enabled && (
            <div className="chat-alert chat-alert-danger" role="alert">
              <AlertIcon width={16} height={16} />
              <div>
                <strong>Parada de emergência ativa</strong>
                <span>
                  {status.emergency.reason || 'Sem motivo registrado.'} ·{' '}
                  {status.emergency.stoppedAt
                    ? timeAgo(status.emergency.stoppedAt)
                    : 'agora'}
                </span>
              </div>
            </div>
          )}

          <div className="admin-ai-grid">
            <div className="stat-card">
              <span className="stat-label">Provedor</span>
              <strong className="stat-value admin-ai-value">
                {status.provider.id}
              </strong>
              <span className="stat-hint">
                {status.provider.model}
                {status.providerConfig.hasApiKey ? ' · chave no servidor' : ''}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Tokens hoje</span>
              <strong className="stat-value">
                {usage?.dailyTokens.toLocaleString('pt-BR')}
              </strong>
              <span className="stat-hint">
                de {usage?.dailyLimit.toLocaleString('pt-BR')}
              </span>
              <div className="usage-bar" aria-hidden="true">
                <span style={{ width: `${usagePercent}%` }} />
              </div>
            </div>
            <div className="stat-card">
              <span className="stat-label">Operações em execução</span>
              <strong className="stat-value">{status.runningOperations}</strong>
              <span className="stat-hint">chamadas em andamento</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Ferramentas</span>
              <strong className="stat-value">{status.tools.length}</strong>
              <span className="stat-hint">somente leitura de arquivos</span>
            </div>
          </div>

          <div className="stop-box">
            <div>
              <strong>
                {status.emergency.enabled
                  ? 'Parada de emergência'
                  : 'Reativar a IA'}
              </strong>
              <p>
                {status.emergency.enabled
                  ? 'Interrompe chamadas em andamento e bloqueia novas mensagens até a retomada.'
                  : 'A retomada é registrada na auditoria e reabilita chat e aprovações.'}
              </p>
            </div>

            {status.emergency.enabled ? (
              <div className="stop-controls">
                <input
                  className="input"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Motivo da parada"
                  maxLength={300}
                  aria-label="Motivo da parada"
                />
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleStop}
                  disabled={busy !== null}
                >
                  {busy === 'stop' ? 'Parando…' : 'Parar IA agora'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleResume}
                disabled={busy !== null}
              >
                <CheckIcon width={15} height={15} />
                {busy === 'resume' ? 'Retomando…' : 'Retomar IA'}
              </button>
            )}
          </div>

          <div className="admin-tables">
            <div>
              <div className="section-head">
                <h2>Operações recentes</h2>
                <span className="section-note">últimas 30</span>
              </div>
              {operations.length === 0 ? (
                <p className="panel-footnote">Nenhuma operação registrada.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Tipo</th>
                        <th>Status</th>
                        <th>Provedor</th>
                        <th>Início</th>
                        <th>Erro</th>
                      </tr>
                    </thead>
                    <tbody>
                      {operations.slice(0, 10).map((operation) => (
                        <tr key={operation.id}>
                          <td>{operation.kind}</td>
                          <td>
                            <span
                              className={`badge operation-status-${operation.status}`}
                            >
                              {operation.status}
                            </span>
                          </td>
                          <td>{operation.provider ?? '—'}</td>
                          <td>{timeAgo(operation.started_at)}</td>
                          <td>{operation.error ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <div className="section-head">
                <h2>Auditoria</h2>
                <span className="section-note">somente acréscimo</span>
              </div>
              {audit.length === 0 ? (
                <p className="panel-footnote">Nenhum evento registrado.</p>
              ) : (
                <ul className="audit-list">
                  {audit.slice(0, 12).map((entry) => (
                    <li key={entry.id}>
                      <span className="audit-event">{entry.event}</span>
                      <span className="audit-user">
                        {entry.email ?? entry.user_id ?? 'sistema'}
                      </span>
                      <span className="audit-time">{timeAgo(entry.created_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <p className="panel-footnote">
            <InfoIcon width={12} height={12} /> O painel não permite alterar
            permissões, modelo ou chaves pela interface. A configuração do provedor
            permanece no servidor.
          </p>
        </>
      )}
    </section>
  );
}

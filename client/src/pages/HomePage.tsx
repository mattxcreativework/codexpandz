import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { ProjectCard } from '../components/ProjectCard';
import {
  AlertIcon,
  ArrowRightIcon,
  FolderIcon,
  PlusIcon,
  SettingsIcon,
  SparklesIcon
} from '../components/icons';
import { useAuth } from '../context/AuthContext';
import { useProjects } from '../context/ProjectsContext';
import { api, errorMessage } from '../lib/api';
import { displayName, formatDate, greeting } from '../lib/format';
import type { AiStatus } from '../types';

export function HomePage() {
  const { user } = useAuth();
  const { projects, loading } = useProjects();
  const navigate = useNavigate();

  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    api
      .aiStatus()
      .then((data) => {
        if (!cancelled) setAiStatus(data);
      })
      .catch(() => {
        if (!cancelled) setAiStatus(null);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const firstName = displayName(user?.name ?? null, user?.email ?? '').split(' ')[0];
  const recent = projects.slice(0, 3);
  const aiStopped = aiStatus?.emergency.enabled === false;

  const handleQuickSend = async (event: FormEvent) => {
    event.preventDefault();
    const content = prompt.trim();
    if (!content || sending || aiStopped) return;

    setSending(true);
    setAiError(null);

    try {
      const created = await api.createConversation({ projectId: null });
      await api.sendMessage(created.conversation.id, { content });
      setPrompt('');
      navigate(`/chat/${created.conversation.id}`);
    } catch (sendError) {
      setAiError(errorMessage(sendError));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="page-inner">
      <header className="page-head">
        <div>
          <span className="eyebrow">Visão geral</span>
          <h1 className="page-title">
            {greeting()}, {firstName}
          </h1>
          <p className="page-subtitle">
            Converse com a Xpandz AI ou continue de onde parou nos seus projetos.
          </p>
        </div>
      </header>

      <section className="ai-card" aria-label="Xpandz AI">
        <div className="ai-card-head">
          <span className="ai-badge-icon">
            <SparklesIcon width={20} height={20} />
          </span>
          <div>
            <h2>Xpandz AI</h2>
            <p>
              {aiStatus
                ? `${aiStatus.provider.id === 'mock' ? 'Modo demonstração local' : aiStatus.provider.id} · ${aiStatus.provider.model}`
                : 'Verificando provedor…'}
            </p>
          </div>
          {aiStatus ? (
            <span className={`badge ${aiStopped ? 'badge-danger' : 'badge-ok'}`}>
              {aiStopped ? 'Interrompida' : 'Disponível'}
            </span>
          ) : (
            <span className="badge">Offline</span>
          )}
        </div>

        {aiStopped ? (
          <div className="chat-alert chat-alert-danger" role="alert">
            <AlertIcon width={16} height={16} />
            <div>
              <strong>A IA está interrompida pelo administrador.</strong>
              <span>
                {aiStatus?.emergency.reason ||
                  'Novas mensagens estão bloqueadas no servidor.'}
              </span>
            </div>
          </div>
        ) : (
          <form className="ai-composer" onSubmit={handleQuickSend}>
            <input
              className="ai-quick-input"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Descreva o que você quer construir…"
              maxLength={aiStatus?.limits.maxMessageChars ?? 8000}
              disabled={sending}
              aria-label="Mensagem para a Xpandz AI"
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={sending || !prompt.trim()}
            >
              {sending ? 'Enviando…' : 'Enviar'}
            </button>
          </form>
        )}

        {aiError && (
          <p className="form-error" role="alert">
            {aiError}
          </p>
        )}

        <p className="ai-note">
          A IA nunca altera arquivos sozinha: cada mudança vira uma proposta que
          você revisa e aprova.{' '}
          <Link to="/chat" className="inline-link">
            Abrir chat completo
          </Link>
        </p>
      </section>

      <section className="stat-grid" aria-label="Resumo da conta">
        <div className="stat-card">
          <span className="stat-label">Projetos</span>
          <strong className="stat-value">{loading ? '—' : projects.length}</strong>
          <span className="stat-hint">criados por você</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Conta</span>
          <strong className="stat-value">
            {user ? formatDate(user.createdAt) : '—'}
          </strong>
          <span className="stat-hint">desde o primeiro acesso</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Acesso</span>
          <strong className="stat-value">
            {user?.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Usuário'}
          </strong>
          <span className="stat-hint">definido pelo servidor</span>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>Acesso rápido</h2>
        </div>
        <div className="quick-grid">
          <Link to="/projects?new=1" className="quick-card">
            <span className="quick-icon">
              <PlusIcon />
            </span>
            <div>
              <strong>Novo projeto</strong>
              <span>Comece do zero em segundos.</span>
            </div>
            <ArrowRightIcon className="quick-arrow" width={16} height={16} />
          </Link>

          <Link to="/projects" className="quick-card">
            <span className="quick-icon">
              <FolderIcon />
            </span>
            <div>
              <strong>Meus projetos</strong>
              <span>Continue de onde parou.</span>
            </div>
            <ArrowRightIcon className="quick-arrow" width={16} height={16} />
          </Link>

          <Link to="/settings" className="quick-card">
            <span className="quick-icon">
              <SettingsIcon />
            </span>
            <div>
              <strong>Configurações</strong>
              <span>Perfil, tema e conta.</span>
            </div>
            <ArrowRightIcon className="quick-arrow" width={16} height={16} />
          </Link>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>Projetos recentes</h2>
          {projects.length > 0 && (
            <Link to="/projects" className="section-link">
              Ver todos
              <ArrowRightIcon width={14} height={14} />
            </Link>
          )}
        </div>

        {loading ? (
          <div className="card-grid">
            {[0, 1, 2].map((index) => (
              <div key={index} className="project-card skeleton-card" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <EmptyState
            icon={<FolderIcon width={22} height={22} />}
            title="Nenhum projeto ainda"
            description="Crie seu primeiro projeto para começar a organizar suas ideias."
            action={
              <Link to="/projects?new=1" className="btn btn-primary">
                <PlusIcon width={16} height={16} />
                Criar projeto
              </Link>
            }
          />
        ) : (
          <div className="card-grid">
            {recent.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

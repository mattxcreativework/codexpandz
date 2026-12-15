import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { ProjectCard } from '../components/ProjectCard';
import {
  ArrowRightIcon,
  FolderIcon,
  PlusIcon,
  SettingsIcon,
  SparklesIcon
} from '../components/icons';
import { useAuth } from '../context/AuthContext';
import { useProjects } from '../context/ProjectsContext';
import { displayName, formatDate, greeting } from '../lib/format';

export function HomePage() {
  const { user } = useAuth();
  const { projects, loading } = useProjects();

  const firstName = displayName(user?.name ?? null, user?.email ?? '').split(' ')[0];
  const recent = projects.slice(0, 3);

  return (
    <div className="page-inner">
      <header className="page-head">
        <div>
          <span className="eyebrow">Visão geral</span>
          <h1 className="page-title">
            {greeting()}, {firstName}
          </h1>
          <p className="page-subtitle">
            Sua fundação está pronta. O assistente de IA chega no próximo passo.
          </p>
        </div>
      </header>

      <section className="ai-card" aria-label="CodeXpandz AI">
        <div className="ai-card-head">
          <span className="ai-badge-icon">
            <SparklesIcon width={20} height={20} />
          </span>
          <div>
            <h2>CodeXpandz AI</h2>
            <p>Seu futuro copiloto de desenvolvimento.</p>
          </div>
          <span className="badge badge-soon">Em breve</span>
        </div>

        <div className="ai-composer" aria-disabled="true">
          <span className="ai-placeholder">Descreva o que você quer construir…</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled
            title="Disponível no Passo 2"
          >
            Enviar
          </button>
        </div>

        <p className="ai-note">
          O motor de IA será integrado no Passo 2. Esta área já está reservada na
          arquitetura.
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

import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useProjects } from '../context/ProjectsContext';
import { useTheme } from '../context/ThemeContext';
import { Logo } from './Logo';
import {
  FolderIcon,
  HomeIcon,
  MoonIcon,
  PlusIcon,
  SettingsIcon,
  ShieldIcon,
  SparklesIcon,
  SunIcon
} from './icons';

interface SidebarProps {
  onNavigate?: () => void;
}

function navClass({ isActive }: { isActive: boolean }): string {
  return `nav-item${isActive ? ' is-active' : ''}`;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const { user } = useAuth();
  const { projects } = useProjects();
  const { theme, toggleTheme } = useTheme();
  const recent = projects.slice(0, 5);

  return (
    <aside className="sidebar" aria-label="Navegação principal">
      <div className="sidebar-brand">
        <Link
          to="/"
          className="brand-link"
          onClick={onNavigate}
          aria-label="CodeXpandz — página inicial"
        >
          <Logo size={34} />
        </Link>
      </div>

      <Link
        to="/projects?new=1"
        className="btn btn-primary sidebar-new"
        onClick={onNavigate}
      >
        <PlusIcon width={18} height={18} />
        Novo projeto
      </Link>

      <nav className="nav">
        <NavLink to="/" end className={navClass} onClick={onNavigate}>
          <HomeIcon />
          Início
        </NavLink>
        <NavLink to="/projects" className={navClass} onClick={onNavigate}>
          <FolderIcon />
          Projetos
        </NavLink>
        <NavLink to="/chat" className={navClass} onClick={onNavigate}>
          <SparklesIcon />
          Xpandz AI
        </NavLink>
        <NavLink to="/settings" className={navClass} onClick={onNavigate}>
          <SettingsIcon />
          Configurações
        </NavLink>
      </nav>

      <div className="sidebar-section">
        <p className="section-label">Recentes</p>
        {recent.length === 0 ? (
          <p className="sidebar-empty">Nenhum projeto ainda. Crie o primeiro.</p>
        ) : (
          <ul className="recent-list">
            {recent.map((project) => (
              <li key={project.id}>
                <Link
                  to={`/projects/${project.id}`}
                  className="recent-item"
                  onClick={onNavigate}
                >
                  <span className="recent-dot" aria-hidden="true" />
                  <span className="recent-name">{project.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="sidebar-footer">
        {user?.role === 'SUPER_ADMIN' && (
          <span className="role-pill">
            <ShieldIcon width={13} height={13} />
            Super Admin
          </span>
        )}
        <button type="button" className="sidebar-action" onClick={toggleTheme}>
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          <span>{theme === 'dark' ? 'Modo claro' : 'Modo escuro'}</span>
        </button>
        <span className="sidebar-version">CodeXpandz · v0.1</span>
      </div>
    </aside>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../lib/api';
import { displayName } from '../lib/format';
import { Avatar } from './Avatar';
import {
  ChevronDownIcon,
  LogOutIcon,
  MoonIcon,
  SettingsIcon,
  ShieldIcon,
  SunIcon
} from './icons';

export function ProfileMenu() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { push } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!user) return null;

  const handleLogout = async () => {
    setOpen(false);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      push('error', errorMessage(error));
    }
  };

  return (
    <div className="profile" ref={containerRef}>
      <button
        type="button"
        className="profile-trigger"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menu do perfil"
      >
        <Avatar name={user.name} email={user.email} size={36} />
        <ChevronDownIcon
          width={15}
          height={15}
          className={`profile-chevron${open ? ' is-open' : ''}`}
        />
      </button>

      {open && (
        <div className="profile-menu" role="menu">
          <div className="profile-header">
            <Avatar name={user.name} email={user.email} size={44} />
            <div className="profile-identity">
              <strong>{displayName(user.name, user.email)}</strong>
              <span>{user.email}</span>
            </div>
          </div>

          {user.role === 'SUPER_ADMIN' && (
            <span className="role-pill role-pill-block">
              <ShieldIcon width={13} height={13} />
              Super Admin
            </span>
          )}

          <div className="menu-divider" />

          <Link
            to="/settings"
            className="menu-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <SettingsIcon />
            Configurações
          </Link>

          <button type="button" className="menu-item" role="menuitem" onClick={toggleTheme}>
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            {theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
          </button>

          <div className="menu-divider" />

          <button
            type="button"
            className="menu-item menu-item-danger"
            role="menuitem"
            onClick={handleLogout}
          >
            <LogOutIcon />
            Sair
          </button>
        </div>
      )}
    </div>
  );
}

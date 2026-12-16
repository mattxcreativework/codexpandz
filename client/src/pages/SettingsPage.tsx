import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AdminAiPanel } from '../components/AdminAiPanel';
import { Avatar } from '../components/Avatar';
import { LogOutIcon, ShieldIcon } from '../components/icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { displayName, formatDate } from '../lib/format';
import type { AdminUser } from '../types';

export function SettingsPage() {
  const { user, updateProfile, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { push } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminUser[] | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role !== 'SUPER_ADMIN') return;

    let cancelled = false;
    api
      .listUsers()
      .then((data) => {
        if (!cancelled) setAdminUsers(data.users);
      })
      .catch((loadError) => {
        if (!cancelled) setAdminError(errorMessage(loadError));
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) return null;

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);

    try {
      await updateProfile(name.trim());
      push('success', 'Perfil atualizado.');
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (logoutError) {
      push('error', errorMessage(logoutError));
    }
  };

  return (
    <div className="page-inner settings">
      <header className="page-head">
        <span className="eyebrow">Preferências</span>
        <h1 className="page-title">Configurações</h1>
        <p className="page-subtitle">Gerencie seu perfil, aparência e conta.</p>
      </header>

      <section className="panel">
        <div className="panel-head">
          <h2>Perfil</h2>
          <p>Como você aparece dentro do CodeXpandz.</p>
        </div>

        <div className="profile-row">
          <Avatar name={user.name} email={user.email} size={56} />
          <div>
            <strong>{displayName(user.name, user.email)}</strong>
            <span>{user.email}</span>
          </div>
        </div>

        <form className="form" onSubmit={handleSave}>
          <div className="field">
            <label htmlFor="profile-name">Nome de exibição</label>
            <input
              id="profile-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              placeholder="Seu nome"
            />
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar perfil'}
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Aparência</h2>
          <p>Escolha o tema da interface.</p>
        </div>

        <div className="theme-options" role="radiogroup" aria-label="Tema">
          <button
            type="button"
            className={`theme-card${theme === 'dark' ? ' is-selected' : ''}`}
            onClick={() => setTheme('dark')}
            role="radio"
            aria-checked={theme === 'dark'}
          >
            <span className="theme-swatch theme-swatch-dark" aria-hidden="true" />
            <span>Escuro</span>
          </button>

          <button
            type="button"
            className={`theme-card${theme === 'light' ? ' is-selected' : ''}`}
            onClick={() => setTheme('light')}
            role="radio"
            aria-checked={theme === 'light'}
          >
            <span className="theme-swatch theme-swatch-light" aria-hidden="true" />
            <span>Claro</span>
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Conta</h2>
          <p>Informações de acesso.</p>
        </div>

        <dl className="info-list">
          <div>
            <dt>E-mail</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Nível de acesso</dt>
            <dd>
              <span
                className={`badge ${user.role === 'SUPER_ADMIN' ? 'badge-admin' : 'badge-neutral'}`}
              >
                {user.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Usuário'}
              </span>
            </dd>
          </div>
          <div>
            <dt>Membro desde</dt>
            <dd>{formatDate(user.createdAt)}</dd>
          </div>
          <div>
            <dt>Autenticação</dt>
            <dd>Código por e-mail (sem senha)</dd>
          </div>
        </dl>

        <div className="form-actions">
          <button type="button" className="btn btn-danger-ghost" onClick={handleLogout}>
            <LogOutIcon width={15} height={15} />
            Sair da conta
          </button>
        </div>
      </section>

      {user.role === 'SUPER_ADMIN' && (
        <section className="panel panel-admin">
          <div className="panel-head panel-head-row">
            <div>
              <h2>
                <ShieldIcon width={16} height={16} />
                Administração
              </h2>
              <p>Apenas o proprietário configurado no servidor possui este nível.</p>
            </div>
            <span className="badge badge-admin">Super Admin</span>
          </div>

          {adminError ? (
            <p className="form-error" role="alert">
              {adminError}
            </p>
          ) : adminUsers === null ? (
            <div className="boot-inline">
              <span className="spinner" aria-hidden="true" />
              <span>Carregando usuários…</span>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Usuário</th>
                    <th>E-mail</th>
                    <th>Nível</th>
                    <th>Projetos</th>
                    <th>Desde</th>
                  </tr>
                </thead>
                <tbody>
                  {adminUsers.map((entry) => (
                    <tr key={entry.id}>
                      <td>{displayName(entry.name, entry.email)}</td>
                      <td className="mono">{entry.email}</td>
                      <td>
                        <span
                          className={`badge ${entry.role === 'SUPER_ADMIN' ? 'badge-admin' : 'badge-neutral'}`}
                        >
                          {entry.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Usuário'}
                        </span>
                      </td>
                      <td>{entry.projectCount}</td>
                      <td>{formatDate(entry.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="panel-footnote">
            A promoção de administradores não é exposta pela API. O nível é
            aplicado exclusivamente pela configuração <code>SUPER_ADMIN_EMAIL</code>.
          </p>
        </section>
      )}

      {user.role === 'SUPER_ADMIN' && <AdminAiPanel />}
    </div>
  );
}

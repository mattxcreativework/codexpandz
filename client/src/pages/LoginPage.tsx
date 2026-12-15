import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from '../components/Logo';
import {
  ArrowRightIcon,
  CheckIcon,
  MailIcon,
  ShieldIcon,
  SparklesIcon
} from '../components/icons';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api';

const RESEND_SECONDS = 60;

export function LoginPage() {
  const { status, requestCode, verifyCode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from =
    (location.state as { from?: string } | null)?.from ?? '/';

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  if (status === 'authenticated') {
    return <Navigate to={from} replace />;
  }

  const sendCode = async (targetEmail: string): Promise<boolean> => {
    setSending(true);
    setError(null);
    setNotice(null);

    try {
      await requestCode(targetEmail);
      setCooldown(RESEND_SECONDS);
      setNotice('Código enviado. Confira sua caixa de entrada.');
      return true;
    } catch (requestError) {
      setError(errorMessage(requestError));
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleEmail = async (event: FormEvent) => {
    event.preventDefault();
    const target = email.trim();

    if (!target) {
      setError('Informe seu e-mail.');
      return;
    }

    const sent = await sendCode(target);
    if (sent) {
      setEmail(target);
      setStep('code');
      setCode('');
    }
  };

  const handleCode = async (event: FormEvent) => {
    event.preventDefault();

    if (!/^\d{6}$/.test(code)) {
      setError('Digite os 6 dígitos do código.');
      return;
    }

    setVerifying(true);
    setError(null);

    try {
      await verifyCode(email, code);
      navigate(from, { replace: true });
    } catch (verifyError) {
      setError(errorMessage(verifyError));
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    const sent = await sendCode(email);
    if (sent) setCode('');
  };

  const resetToEmail = () => {
    setStep('email');
    setCode('');
    setError(null);
    setNotice(null);
  };

  return (
    <div className="login-page">
      <section className="login-brand" aria-label="Sobre o CodeXpandz">
        <div className="login-brand-inner">
          <Logo size={38} />

          <div>
            <h2>Build beyond limits.</h2>
            <p>
              A fundação da sua plataforma de desenvolvimento assistido por
              inteligência artificial — segura, organizada e pronta para evoluir.
            </p>
          </div>

          <ul className="login-features">
            <li>
              <SparklesIcon />
              <div>
                <strong>Base preparada para IA</strong>
                <span>Arquitetura modular para agentes, chat e automações.</span>
              </div>
            </li>
            <li>
              <ShieldIcon />
              <div>
                <strong>Segurança desde o dia 1</strong>
                <span>Sessões, CSRF, rate limit e permissões no backend.</span>
              </div>
            </li>
            <li>
              <CheckIcon />
              <div>
                <strong>Sem senhas</strong>
                <span>Acesso por código de e-mail, de uso único e curta duração.</span>
              </div>
            </li>
          </ul>

          <span className="login-version">CodeXpandz · Passo 1</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-mobile-brand">
            <Logo size={34} />
          </div>

          {step === 'email' ? (
            <>
              <header className="login-head">
                <span className="eyebrow">Acesso seguro</span>
                <h1>Entrar no CodeXpandz</h1>
                <p>
                  Sem senhas. Digite seu e-mail e receba um código de acesso de
                  uso único.
                </p>
              </header>

              <form className="form" onSubmit={handleEmail}>
                <div className="field">
                  <label htmlFor="email">E-mail</label>
                  <input
                    id="email"
                    type="email"
                    className="input input-lg"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="voce@exemplo.com"
                    autoComplete="email"
                    autoFocus
                    required
                  />
                </div>

                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="btn btn-primary btn-block btn-lg"
                  disabled={sending}
                >
                  {sending ? 'Enviando…' : 'Enviar código'}
                  {!sending && <ArrowRightIcon width={17} height={17} />}
                </button>
              </form>

              <p className="login-footnote">
                <ShieldIcon width={14} height={14} />
                Códigos expiram rapidamente e só podem ser usados uma vez.
              </p>
            </>
          ) : (
            <>
              <header className="login-head">
                <span className="eyebrow">
                  <MailIcon width={14} height={14} />
                  Verificação
                </span>
                <h1>Confira seu e-mail</h1>
                <p>
                  Enviamos um código de 6 dígitos para <strong>{email}</strong>.
                </p>
              </header>

              <form className="form" onSubmit={handleCode}>
                <div className="field">
                  <label htmlFor="code">Código de acesso</label>
                  <input
                    id="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    className="input input-lg input-code"
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="000000"
                    maxLength={6}
                    autoFocus
                    required
                  />
                </div>

                {notice && (
                  <p className="form-notice" role="status">
                    {notice}
                  </p>
                )}

                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="btn btn-primary btn-block btn-lg"
                  disabled={verifying}
                >
                  {verifying ? 'Verificando…' : 'Entrar'}
                </button>
              </form>

              <div className="login-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleResend}
                  disabled={cooldown > 0 || sending}
                >
                  {cooldown > 0 ? `Reenviar em ${cooldown}s` : 'Reenviar código'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={resetToEmail}
                >
                  Usar outro e-mail
                </button>
              </div>

              {import.meta.env.DEV && (
                <p className="dev-hint">
                  Ambiente local: o código aparece no terminal do servidor
                  (<code>npm run dev</code>).
                </p>
              )}
            </>
          )}

          <div className="login-trust">
            <span>
              <CheckIcon width={14} height={14} />
              Sessão protegida
            </span>
            <span>
              <CheckIcon width={14} height={14} />
              Código de uso único
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

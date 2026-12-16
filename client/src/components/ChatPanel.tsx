import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent
} from 'react';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import type {
  AiContextInfo,
  AiMessage,
  AiProposal,
  AiStatus
} from '../types';
import { ProposalReview } from './ProposalReview';
import { renderRichText } from './rich-text';
import {
  AlertIcon,
  ArrowRightIcon,
  InfoIcon,
  SparklesIcon
} from './icons';

interface ChatPanelProps {
  projectId?: string;
  conversationId?: string | null;
  onConversationCreated?: (conversationId: string) => void;
  onProposalHandled?: () => void;
  variant?: 'full' | 'compact';
}

function formatTokens(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return value.toLocaleString('pt-BR');
}

const SUGGESTIONS = [
  'Explique a estrutura deste projeto.',
  'Crie um README.md com a descrição do projeto.',
  'Sugira melhorias de organização e segurança.'
];

export function ChatPanel({
  projectId,
  conversationId,
  onConversationCreated,
  onProposalHandled,
  variant = 'full'
}: ChatPanelProps) {
  const { push } = useToast();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [activeId, setActiveId] = useState<string | null>(conversationId ?? null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [context, setContext] = useState<AiContextInfo | null>(null);
  const [lastProposal, setLastProposal] = useState<AiProposal | null>(null);
  const [proposalMessageId, setProposalMessageId] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<AiProposal | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const skipNextLoadRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    api
      .aiStatus()
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch((statusError) => {
        if (!cancelled) setError(errorMessage(statusError));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setActiveId(conversationId ?? null);
  }, [conversationId]);

  useEffect(() => {
    if (!projectId || conversationId) return;

    let cancelled = false;
    api
      .listConversations(projectId)
      .then((data) => {
        if (cancelled) return;
        const latest = data.conversations[0];
        if (latest) setActiveId(latest.id);
      })
      .catch(() => {
        // The empty state still allows starting a fresh conversation.
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, conversationId]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setContext(null);
      return;
    }

    // A brand new conversation is populated by the send response; loading it
    // here would race with that response and clear the inline proposal.
    if (skipNextLoadRef.current === activeId) {
      skipNextLoadRef.current = null;
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getConversation(activeId)
      .then((data) => {
        if (cancelled) return;
        setMessages(data.messages);
        setLastProposal(null);
        setProposalMessageId(null);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeId]);

  useEffect(() => {
    logRef.current?.scrollTo({
      top: logRef.current.scrollHeight,
      behavior: 'smooth'
    });
  }, [messages, sending]);

  const disabled = status?.emergency.enabled === false;

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    const content = input.trim();
    if (!content || sending || disabled) return;

    setSending(true);
    setError(null);

    try {
      let id = activeId;

      if (!id) {
        const created = await api.createConversation({ projectId: projectId ?? null });
        id = created.conversation.id;
        skipNextLoadRef.current = id;
        setActiveId(id);
        onConversationCreated?.(id);
      }

      const result = await api.sendMessage(id, {
        content,
        ...(projectId ? { projectId } : {})
      });

      setMessages((current) => [
        ...current,
        result.userMessage,
        result.assistantMessage
      ]);
      setContext(result.context);
      setInput('');

      if (result.proposal) {
        setLastProposal(result.proposal);
        setProposalMessageId(result.assistantMessage.id);
      } else {
        setLastProposal(null);
        setProposalMessageId(null);
      }

      for (const warning of result.warnings) {
        push('info', warning);
      }

      api.aiStatus().then(setStatus).catch(() => undefined);
    } catch (sendError) {
      setError(errorMessage(sendError));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className={`chat-panel chat-panel-${variant}`}>
      <div className="chat-head">
        <div className="chat-head-main">
          <span className="ai-badge-icon ai-badge-sm">
            <SparklesIcon width={17} height={17} />
          </span>
          <div>
            <h3>Xpandz AI</h3>
            <p>
              {status
                ? `${status.provider.id === 'mock' ? 'Provedor mock local' : status.provider.id} · ${status.provider.model}`
                : 'Verificando provedor…'}
            </p>
          </div>
        </div>
        {status && (
          <div className="chat-badges">
            <span className="badge">{status.provider.model}</span>
            <span className="badge">
              {formatTokens(status.usage.dailyTokens)} /{' '}
              {formatTokens(status.usage.dailyLimit)} tokens hoje
            </span>
          </div>
        )}
      </div>

      {disabled && (
        <div className="chat-alert chat-alert-danger" role="alert">
          <AlertIcon width={16} height={16} />
          <div>
            <strong>IA interrompida pelo administrador.</strong>
            <span>
              {status?.emergency.reason || 'Novas mensagens estão bloqueadas no servidor.'}
            </span>
          </div>
        </div>
      )}

      <div className="chat-log" ref={logRef} aria-live="polite">
        {loading ? (
          <div className="boot-inline">
            <span className="spinner" aria-hidden="true" />
            <span>Carregando conversa…</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="chat-empty">
            <span className="chat-empty-icon">
              <SparklesIcon width={22} height={22} />
            </span>
            <h4>Converse com a Xpandz AI</h4>
            <p>
              Ela lê apenas o contexto do projeto ativo, propõe mudanças e nunca
              altera arquivos sem a sua aprovação.
            </p>
            <div className="chat-suggestions">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="chat-suggestion"
                  onClick={() => setInput(suggestion)}
                  disabled={disabled}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => (
            <article
              key={message.id}
              className={`chat-message chat-message-${message.role}`}
            >
              <span className="chat-avatar" aria-hidden="true">
                {message.role === 'user' ? 'Você' : <SparklesIcon width={15} height={15} />}
              </span>
              <div className="chat-bubble">
                <p className="chat-text">{renderRichText(message.content)}</p>
                {message.role === 'assistant' && (
                  <span className="chat-meta">
                    {message.provider ?? 'ia'} · {message.model ?? 'modelo'} ·{' '}
                    {formatTokens(message.outputTokens)} tokens de saída
                  </span>
                )}

                {lastProposal && message.id === proposalMessageId && (
                  <div className="proposal-inline">
                    <div className="proposal-inline-head">
                      <span className="badge badge-proposal">Proposta pendente</span>
                      <strong>{lastProposal.summary}</strong>
                    </div>
                    <p>
                      {lastProposal.operations.length} operação(ões) em{' '}
                      {lastProposal.operations.map((op) => op.path).join(', ')}
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setReviewing(lastProposal)}
                    >
                      Revisar alteração
                      <ArrowRightIcon width={14} height={14} />
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))
        )}

        {sending && (
          <div className="chat-message chat-message-assistant">
            <span className="chat-avatar" aria-hidden="true">
              <SparklesIcon width={15} height={15} />
            </span>
            <div className="chat-bubble chat-typing">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
      </div>

      {context && (
        <div className="chat-context">
          <InfoIcon width={14} height={14} />
          <span>
            Contexto: {context.files.length} arquivo(s) · {context.estimatedTokens}{' '}
            tokens estimados
            {context.suspiciousCount > 0
              ? ` · ${context.suspiciousCount} arquivo(s) suspeito(s)`
              : ''}
          </span>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <form className="chat-composer" onSubmit={handleSubmit}>
        <textarea
          className="chat-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            disabled
              ? 'A IA está interrompida.'
              : 'Descreva o que você quer entender ou construir…'
          }
          rows={variant === 'compact' ? 2 : 3}
          maxLength={status?.limits.maxMessageChars ?? 8000}
          disabled={disabled || sending}
        />
        <div className="chat-composer-foot">
          <span className="chat-hint">
            Enter envia · Shift + Enter quebra linha · alterações exigem aprovação
          </span>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={disabled || sending || !input.trim()}
          >
            {sending ? 'Enviando…' : 'Enviar'}
            <ArrowRightIcon width={14} height={14} />
          </button>
        </div>
      </form>

      {reviewing && (
        <ProposalReview
          proposal={reviewing}
          onClose={() => setReviewing(null)}
          onApplied={() => {
            setReviewing(null);
            setLastProposal(null);
            onProposalHandled?.();
            push('success', 'Proposta aplicada com sucesso.');
          }}
          onRejected={() => {
            setReviewing(null);
            setLastProposal(null);
            onProposalHandled?.();
            push('success', 'Proposta rejeitada.');
          }}
        />
      )}
    </div>
  );
}

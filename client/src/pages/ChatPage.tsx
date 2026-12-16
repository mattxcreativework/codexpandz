import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChatPanel } from '../components/ChatPanel';
import { EmptyState } from '../components/EmptyState';
import {
  FolderIcon,
  PlusIcon,
  SparklesIcon
} from '../components/icons';
import { api, errorMessage } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { AiConversation } from '../types';

export function ChatPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<AiConversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(() => {
    let cancelled = false;

    api
      .listConversations()
      .then((data) => {
        if (cancelled) return;
        setConversations(data.conversations);
        if (!conversationId && data.conversations[0]) {
          navigate(`/chat/${data.conversations[0].id}`, { replace: true });
        }
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError));
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId, navigate]);

  useEffect(() => load(), [load, refreshKey]);

  const handleNew = async () => {
    setCreating(true);
    setError(null);

    try {
      const created = await api.createConversation({ projectId: null });
      setConversations((current) => [
        created.conversation,
        ...(current ?? [])
      ]);
      navigate(`/chat/${created.conversation.id}`);
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="page-inner chat-page">
      <header className="page-head page-head-row">
        <div>
          <span className="eyebrow">Assistente</span>
          <h1 className="page-title">Xpandz AI</h1>
          <p className="page-subtitle">
            Converse sobre seus projetos. A IA lê contexto selecionado, propõe
            alterações e espera sua aprovação.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleNew}
          disabled={creating}
        >
          <PlusIcon width={16} height={16} />
          {creating ? 'Criando…' : 'Nova conversa'}
        </button>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="chat-layout">
        <aside className="conversation-panel" aria-label="Conversas">
          <div className="conversation-panel-head">
            <strong>Conversas</strong>
            <span>{conversations?.length ?? 0}</span>
          </div>

          {conversations === null ? (
            <div className="boot-inline">
              <span className="spinner" aria-hidden="true" />
              <span>Carregando…</span>
            </div>
          ) : conversations.length === 0 ? (
            <EmptyState
              icon={<SparklesIcon width={20} height={20} />}
              title="Nenhuma conversa"
              description="Comece uma conversa geral ou abra a IA dentro de um projeto."
              action={
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleNew}
                >
                  Começar agora
                </button>
              }
            />
          ) : (
            <ul className="conversation-list">
              {conversations.map((conversation) => (
                <li key={conversation.id}>
                  <button
                    type="button"
                    className={`conversation-item${
                      conversation.id === conversationId ? ' is-active' : ''
                    }`}
                    onClick={() => navigate(`/chat/${conversation.id}`)}
                  >
                    <span className="conversation-icon" aria-hidden="true">
                      {conversation.projectId ? (
                        <FolderIcon width={14} height={14} />
                      ) : (
                        <SparklesIcon width={14} height={14} />
                      )}
                    </span>
                    <span className="conversation-main">
                      <strong>{conversation.title}</strong>
                      <span>
                        {conversation.projectName ?? 'Conversa geral'} ·{' '}
                        {conversation.messageCount} mensagens ·{' '}
                        {timeAgo(conversation.updatedAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <p className="panel-footnote">
            Conversas são privadas e isoladas por usuário. Apagar um projeto remove
            o vínculo das conversas, não o seu histórico de mensagens.
          </p>
        </aside>

        <div className="chat-main">
          <ChatPanel
            conversationId={conversationId ?? null}
            onConversationCreated={(id) => {
              setRefreshKey((value) => value + 1);
              navigate(`/chat/${id}`, { replace: true });
            }}
            onProposalHandled={() => setRefreshKey((value) => value + 1)}
          />
        </div>
      </div>
    </div>
  );
}

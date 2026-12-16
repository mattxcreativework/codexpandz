import type { Database } from '../db/database.js';
import { execute, getAll, getRow } from '../db/database.js';
import { randomId } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { getProject } from '../modules/projects/service.js';

export interface Conversation {
  id: string;
  title: string;
  projectId: string | null;
  projectName: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider: string | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: string;
}

interface ConversationRow {
  id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  created_at: string;
  updated_at: string;
  project_name?: string | null;
  message_count?: number;
}

interface MessageRow {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider: string | null;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  created_at: string;
}

function toConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    title: row.title,
    projectId: row.project_id,
    projectName: row.project_name ?? null,
    messageCount: Number(row.message_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    provider: row.provider,
    model: row.model,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    createdAt: row.created_at
  };
}

export function listConversations(
  db: Database,
  userId: string,
  options: { projectId?: string } = {}
): Conversation[] {
  const rows = options.projectId
    ? getAll<ConversationRow>(
        db,
        `SELECT c.*, p.name AS project_name,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
           FROM conversations c
           LEFT JOIN projects p ON p.id = c.project_id
          WHERE c.user_id = ? AND c.project_id = ?
          ORDER BY c.updated_at DESC
          LIMIT 100`,
        userId,
        options.projectId
      )
    : getAll<ConversationRow>(
        db,
        `SELECT c.*, p.name AS project_name,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
           FROM conversations c
           LEFT JOIN projects p ON p.id = c.project_id
          WHERE c.user_id = ?
          ORDER BY c.updated_at DESC
          LIMIT 100`,
        userId
      );
  return rows.map(toConversation);
}

export function getConversation(
  db: Database,
  userId: string,
  conversationId: string
): Conversation | undefined {
  const row = getRow<ConversationRow>(
    db,
    `SELECT c.*, p.name AS project_name,
            (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
       FROM conversations c
       LEFT JOIN projects p ON p.id = c.project_id
      WHERE c.id = ? AND c.user_id = ?`,
    conversationId,
    userId
  );
  return row ? toConversation(row) : undefined;
}

export function createConversation(
  db: Database,
  userId: string,
  input: { title?: string; projectId?: string | null }
): Conversation {
  if (input.projectId && !getProject(db, userId, input.projectId)) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Projeto não encontrado.');
  }

  const id = randomId();
  const title = input.title?.trim().slice(0, 120) || 'Nova conversa';

  execute(
    db,
    'INSERT INTO conversations (id, user_id, project_id, title) VALUES (?, ?, ?, ?)',
    id,
    userId,
    input.projectId ?? null,
    title
  );

  const conversation = getConversation(db, userId, id);
  if (!conversation) throw new Error('Falha ao criar conversa.');
  return conversation;
}

export function renameConversation(
  db: Database,
  userId: string,
  conversationId: string,
  title: string
): Conversation {
  const existing = getConversation(db, userId, conversationId);
  if (!existing) {
    throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversa não encontrada.');
  }

  const clean = title.trim();
  if (!clean || clean.length > 120) {
    throw new AppError(400, 'INVALID_TITLE', 'O título deve ter entre 1 e 120 caracteres.');
  }

  execute(
    db,
    `UPDATE conversations
        SET title = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ? AND user_id = ?`,
    clean,
    conversationId,
    userId
  );

  const updated = getConversation(db, userId, conversationId);
  if (!updated) throw new Error('Falha ao renomear conversa.');
  return updated;
}

export function deleteConversation(
  db: Database,
  userId: string,
  conversationId: string
): void {
  const result = execute(
    db,
    'DELETE FROM conversations WHERE id = ? AND user_id = ?',
    conversationId,
    userId
  );
  if (result.changes === 0) {
    throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversa não encontrada.');
  }
}

export function setConversationProject(
  db: Database,
  userId: string,
  conversationId: string,
  projectId: string
): void {
  if (!getProject(db, userId, projectId)) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Projeto não encontrado.');
  }
  execute(
    db,
    'UPDATE conversations SET project_id = ? WHERE id = ? AND user_id = ?',
    projectId,
    conversationId,
    userId
  );
}

export function listMessages(
  db: Database,
  userId: string,
  conversationId: string
): Message[] {
  if (!getConversation(db, userId, conversationId)) {
    throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversa não encontrada.');
  }

  return getAll<MessageRow>(
    db,
    `SELECT id, role, content, provider, model, input_tokens, output_tokens, created_at
       FROM messages
      WHERE conversation_id = ?
      ORDER BY created_at ASC, rowid ASC`,
    conversationId
  ).map(toMessage);
}

export interface AddMessageInput {
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string | null;
  model?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  context?: unknown;
}

export function addMessage(db: Database, input: AddMessageInput): Message {
  const id = randomId();

  execute(
    db,
    `INSERT INTO messages
       (id, conversation_id, role, content, provider, model, input_tokens, output_tokens, context_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.conversationId,
    input.role,
    input.content,
    input.provider ?? null,
    input.model ?? null,
    input.inputTokens ?? null,
    input.outputTokens ?? null,
    input.context ? JSON.stringify(input.context) : null
  );

  execute(
    db,
    `UPDATE conversations
        SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?`,
    input.conversationId
  );

  const row = getRow<MessageRow>(
    db,
    `SELECT id, role, content, provider, model, input_tokens, output_tokens, created_at
       FROM messages WHERE id = ?`,
    id
  );
  if (!row) throw new Error('Falha ao registrar mensagem.');
  return toMessage(row);
}

export function autoTitle(
  db: Database,
  userId: string,
  conversationId: string,
  firstUserMessage: string
): void {
  const conversation = getConversation(db, userId, conversationId);
  if (!conversation || conversation.title !== 'Nova conversa') return;

  const title =
    firstUserMessage.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Nova conversa';
  execute(db, 'UPDATE conversations SET title = ? WHERE id = ?', title, conversationId);
}

import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/database.js';
import { AppError } from '../lib/errors.js';
import { assertCan } from './policy.js';
import { recordAiAudit } from './audit.js';
import { getFile, listFiles } from './files.js';
import type { AiPermission, AiUser } from './types.js';

export interface ToolExecutionContext {
  db: Database;
  config: AppConfig;
  user: AiUser;
  projectId: string;
  ip: string | null;
}

interface ToolDefinition {
  permission: AiPermission;
  schema: z.ZodType;
  execute: (input: unknown, context: ToolExecutionContext) => unknown;
}

const listFilesInput = z.object({}).strict();
const readFileInput = z.object({ fileId: z.uuid('Arquivo inválido.') }).strict();

/**
 * Only server-side, read-only tools exist in Step 2. There is deliberately no
 * command execution, test runner, network access or filesystem access tool.
 * The model never picks a tool by name; the orchestrator calls this registry.
 */
const TOOLS: Record<string, ToolDefinition> = {
  list_files: {
    permission: 'files:read',
    schema: listFilesInput,
    execute: (_input, context) => listFiles(context.db, context.user.id, context.projectId)
  },
  read_file: {
    permission: 'files:read',
    schema: readFileInput,
    execute: (input, context) => {
      const { fileId } = input as { fileId: string };
      const file = getFile(context.db, context.user.id, context.projectId, fileId);
      if (!file) {
        throw new AppError(404, 'FILE_NOT_FOUND', 'Arquivo não encontrado.');
      }
      return file;
    }
  }
};

export class AiToolRegistry {
  list(): Array<{ name: string; permission: AiPermission }> {
    return Object.entries(TOOLS).map(([name, tool]) => ({
      name,
      permission: tool.permission
    }));
  }

  execute(name: string, input: unknown, context: ToolExecutionContext): unknown {
    const tool = TOOLS[name];

    if (!tool) {
      recordAiAudit(context.db, {
        event: 'ai.tool.denied',
        userId: context.user.id,
        email: context.user.email,
        tool: name,
        error: 'Ferramenta não autorizada.',
        ip: context.ip
      });
      throw new AppError(403, 'TOOL_NOT_ALLOWED', 'Ferramenta não autorizada.');
    }

    try {
      assertCan(context.user.role, tool.permission);
    } catch (error) {
      recordAiAudit(context.db, {
        event: 'ai.tool.denied',
        userId: context.user.id,
        email: context.user.email,
        tool: name,
        error: 'Permissão negada.',
        ip: context.ip
      });
      throw error;
    }

    const parsed = tool.schema.safeParse(input);
    if (!parsed.success) {
      recordAiAudit(context.db, {
        event: 'ai.tool.denied',
        userId: context.user.id,
        email: context.user.email,
        tool: name,
        error: 'Entrada inválida.',
        ip: context.ip
      });
      throw new AppError(400, 'TOOL_INPUT_INVALID', 'Entrada inválida para a ferramenta.');
    }

    const result = tool.execute(parsed.data, context);

    recordAiAudit(context.db, {
      event: 'ai.tool.used',
      userId: context.user.id,
      email: context.user.email,
      tool: name,
      ip: context.ip,
      metadata: {
        projectId: context.projectId,
        resultCount: Array.isArray(result) ? result.length : 1
      }
    });

    return result;
  }
}

export const aiTools = new AiToolRegistry();

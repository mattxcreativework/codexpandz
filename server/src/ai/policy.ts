import { AppError } from '../lib/errors.js';
import type { UserRole } from '../modules/users/types.js';
import type { AiPermission } from './types.js';

const USER_PERMISSIONS: ReadonlySet<AiPermission> = new Set([
  'ai:chat',
  'project:read',
  'files:read',
  'files:create',
  'files:update',
  'files:delete',
  'proposal:create',
  'proposal:approve'
]);

const SUPER_ADMIN_PERMISSIONS: ReadonlySet<AiPermission> = new Set([
  ...USER_PERMISSIONS,
  'ai:control',
  'audit:read'
]);

/**
 * Backend authority matrix. There is no API to extend it at runtime and the AI
 * can never grant itself a permission: the model only produces *proposals*,
 * which are validated against this table by server code.
 */
export function permissionsFor(role: UserRole): ReadonlySet<AiPermission> {
  return role === 'SUPER_ADMIN' ? SUPER_ADMIN_PERMISSIONS : USER_PERMISSIONS;
}

export function can(role: UserRole, permission: AiPermission): boolean {
  return permissionsFor(role).has(permission);
}

export function assertCan(role: UserRole, permission: AiPermission): void {
  if (!can(role, permission)) {
    throw new AppError(
      403,
      'PERMISSION_DENIED',
      'Seu perfil não tem permissão para executar esta operação.'
    );
  }
}

export type ProposedOperationType = 'create' | 'update' | 'delete';

export const OPERATION_PERMISSION: Record<ProposedOperationType, AiPermission> = {
  create: 'files:create',
  update: 'files:update',
  delete: 'files:delete'
};

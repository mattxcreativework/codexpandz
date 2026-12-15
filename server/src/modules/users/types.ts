export type UserRole = 'USER' | 'SUPER_ADMIN';

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  created_at: string;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  createdAt: string;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER',
    createdAt: row.created_at
  };
}

export type UserRole = 'USER' | 'SUPER_ADMIN';

export interface User {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser extends User {
  projectCount: number;
}

export interface ProjectInput {
  name: string;
  description: string;
}

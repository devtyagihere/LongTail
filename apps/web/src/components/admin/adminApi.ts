import { api } from '@/lib/api';

export interface Overview {
  published: number;
  pending: number;
  retired: number;
  reports: number;
  users: number;
  matches: number;
  generator: boolean;
}

export type AdminCall = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;

export const adminCall =
  (token: string): AdminCall =>
  (path, options) =>
    api(`/admin${path}`, { ...options, token });

import { createContext, useContext } from 'react';
import type { Choice, User } from './api';

export interface Workspace {
  user: User;
  area: string;
  selectedArea: Choice | null;
  version: number;
  saved: (message: string) => void;
}
export const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('No hay sesión de trabajo.');
  return { ...context, canWrite: ['admin','operator'].includes(context.user.role), admin: context.user.role === 'admin' };
}

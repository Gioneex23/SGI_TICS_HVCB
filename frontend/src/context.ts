import { createContext, useContext } from 'react';
import type { Choice, User } from './api';

export interface Workspace {
  user: User;
  area: string;
  selectedArea: Choice | null;
  setSelectedArea: (area: Choice | null) => void;
  version: number;
  headerActions: HTMLDivElement | null;
  notifications: { revision: number; refresh: () => void };
  saved: (message: string) => void;
}
export const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('No hay sesión de trabajo.');
  return { ...context, canWrite: context.user.role === 'admin' };
}

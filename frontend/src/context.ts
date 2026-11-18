import { createContext, useContext } from 'react';
import type { Area, User, Warehouse } from './api';

export interface Workspace {
  user: User;
  area: string;
  areas: Area[];
  warehouses: Warehouse[];
  version: number;
  saved: (message: string) => void;
}
export const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('No hay sesión de trabajo.');
  return { ...context, canWrite: context.user.role !== 'viewer', admin: context.user.role === 'admin' };
}

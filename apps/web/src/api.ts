import { useEffect, useState } from 'react';

export type Role = 'admin' | 'operator' | 'viewer';
export type AssetStatus = 'available' | 'loaned' | 'maintenance' | 'retired';
export type TicketStatus = 'open' | 'in_progress' | 'resolved';
export interface User { id: number; name: string; email: string; role: Role }
export interface Area { id: number; name: string; code: string }
export interface Warehouse { id: number; name: string; kind: 'equipment' | 'supplies'; area_id: number; area_name: string }
export interface FixedAsset { id: number; code: string; name: string; source: 'manual' | 'csv'; updated_at: string; equipment_tag: string | null }
export interface Asset {
  id: number; tag: string; name: string; category: string; serial: string | null; status: AssetStatus;
  area_id: number; area_name: string; warehouse_id: number | null; warehouse_name: string | null;
  fixed_asset_id: number | null; fixed_code: string | null;
}
export interface EventRow {
  id: string; kind?: string; status?: TicketStatus; detail: string; actor_name: string; created_at: string; area_name?: string;
}
export interface Loan {
  id: number; asset_id: number; asset_tag: string; asset_name: string; area_id: number; area_name: string;
  borrower: string; due_on: string; checked_out_at: string; returned_at: string | null; note: string | null; return_note: string | null;
}
export interface Ticket {
  id: number; title: string; description: string; area_id: number; area_name: string; asset_id: number | null;
  asset_tag: string | null; kind: 'support' | 'repair'; priority: 'low' | 'normal' | 'high' | 'urgent';
  status: TicketStatus; created_at: string; creator_name: string; resolved_at: string | null; resolution: string | null;
}
export interface Cost {
  id: number; area_id: number; area_name: string; asset_id: number; asset_tag: string; asset_name: string;
  ticket_id: number | null; kind: 'repair' | 'replacement' | 'other'; amount: string; description: string; incurred_on: string; actor_name: string;
}
export interface Supply { id: number; sku: string; name: string; unit: string }
export interface Stock {
  warehouse_id: number; supply_id: number; quantity: number; minimum: number;
  sku: string; name: string; unit: string; warehouse_name: string; area_name: string; area_id: number;
}
export interface Movement {
  id: string; warehouse_id: number; supply_id: number; delta: number; balance: number; reason: string;
  created_at: string; area_id: number; warehouse_name: string; supply_name: string; sku: string; actor_name: string;
}
export interface Dashboard {
  total_assets: number; available: number; loaned: number; maintenance: number; retired: number;
  open_tickets: number; in_progress_tickets: number; resolved_tickets: number; overdue_loans: number;
  low_stock: number; monthly_cost: string;
  recent_tickets: Pick<Ticket, 'id' | 'title' | 'area_name' | 'kind' | 'status' | 'priority' | 'created_at'>[];
}
export interface Report { columns: string[]; rows: (string | number | null)[][] }

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function api<T>(path: string, options: { method?: 'POST' | 'PATCH'; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const response = await fetch('/api' + path, {
    method: options.method ?? 'GET',
    headers: options.method ? { 'Content-Type': 'application/json' } : undefined,
    body: options.method ? JSON.stringify(options.body ?? {}) : undefined,
    signal: options.signal,
  });
  if (response.status === 204) return undefined as T;
  const content = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login' && path !== '/auth/me') {
      window.dispatchEvent(new Event('session-expired'));
    }
    const message = Array.isArray(content?.message) ? content.message.join(' · ') : content?.message;
    throw new ApiError(message || 'No se pudo completar la solicitud.', response.status);
  }
  if (content === null) throw new Error('La API no devolvió datos.');
  return content as T;
}

export function errorText(error: unknown) {
  if (error instanceof TypeError) return 'No se pudo conectar con la API. Verifica la conexión.';
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
}

export type Load<T> = { data?: T; error?: string; loading: boolean };
export function useData<T>(path: string, version = 0, keepPrevious = false): Load<T> {
  const key = path + ':' + version;
  const [result, setResult] = useState<{ key: string; path: string } & Load<T>>({ key: '', path: '', loading: true });
  useEffect(() => {
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal }).then(
      data => { if (!controller.signal.aborted) setResult({ key, path, data, loading: false }); },
      error => { if (!controller.signal.aborted) setResult({ key, path, error: errorText(error), loading: false }); },
    );
    return () => controller.abort();
  }, [path, key]);
  return result.key === key || (keepPrevious && result.path === path && result.data) ? result : { loading: true };
}
export function areaRows<T extends { area_id: number }>(rows: T[], area: string) {
  return area ? rows.filter(row => String(row.area_id) === area) : rows;
}

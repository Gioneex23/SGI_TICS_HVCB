import { useEffect, useState } from 'react';

export type Role = 'admin' | 'consultation';
export type AssetStatus = 'available' | 'loaned' | 'maintenance' | 'retired';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_user' | 'waiting_external' | 'resolved' | 'closed';
export type TicketKind = 'support' | 'repair' | 'supply';
export interface User {
  id: number; name: string; email: string; role: Role; area_id: number | null;
}
export interface ManagedUser extends User {
  cedula: string | null;
  area_name?: string | null; created_at?: string | null;
}
export interface Area { id: number; name: string; code: string; created_at: string | null }
export interface Warehouse { id: number; name: string; kind: 'equipment' | 'supplies'; area_id: number; area_name: string; created_at: string | null }
export interface FixedAsset { id: number; code: string; name: string; source: 'manual' | 'csv'; updated_at: string; equipment_tag: string | null }
export interface Asset {
  id: number; tag: string; name: string; category: string; serial: string | null; status: AssetStatus;
  area_id: number; area_name: string; warehouse_id: number | null; warehouse_name: string | null;
  fixed_asset_id: number | null; fixed_code: string | null; created_at: string;
  has_computer_profile: boolean;
  has_printer_profile: boolean;
  has_network_profile: boolean;
  has_surveillance_profile: boolean;
}
export interface EventRow {
  id: string; kind?: string; status?: TicketStatus; detail: string; actor_name: string; created_at: string; area_name?: string;
}
export interface Loan {
  id: number; asset_id: number; asset_tag: string; asset_name: string; area_id: number; area_name: string;
  borrower: string; issued_by_name: string | null;
  due_on: string; checked_out_at: string; returned_at: string | null; note: string | null; return_note: string | null;
}
export interface Ticket {
  id: number; title: string; description: string; area_id: number; area_name: string; asset_id: number | null;
  asset_tag: string | null; kind: TicketKind; priority: 'low' | 'normal' | 'high' | 'urgent';
  reported_impact: 'low' | 'medium' | 'high' | null;
  status: TicketStatus; created_at: string; creator_name: string; resolved_at: string | null; resolution: string | null;
  category: string; source: 'staff' | 'portal'; assigned_to: number | null; assignee_name: string | null;
  first_response_at: string | null; response_due_at: string; resolution_due_at: string; closed_at: string | null;
  estimated_resolution_on: string | null;
}
export type TicketSummary = Pick<Ticket, 'id' | 'status' | 'category' | 'priority' | 'created_at' | 'estimated_resolution_on'> &
  { title: string | null };
export type PortalTicket = TicketSummary & { kind: TicketKind; owned: boolean; description: string | null; assignee_name: string | null };
export interface TicketNotification extends Pick<TicketSummary, 'status' | 'title' | 'category' | 'priority' | 'estimated_resolution_on'> {
  id: string; ticket_id: number; created_at: string; ticket_created_at: string;
  kind: 'ticket' | 'message' | 'status' | 'assignment'; event_status: TicketStatus | null;
  assignee_name: string | null; read: boolean; can_open: boolean;
}
export interface ThreadMessage {
  id: string; ticket_id: number; author_id: number; author_name: string; author_role: Role;
  body: string; created_at: string;
}
export interface Cost {
  id: number; area_id: number; area_name: string; asset_id: number; asset_tag: string; asset_name: string;
  ticket_id: number | null; kind: 'repair' | 'replacement' | 'other'; amount: string; description: string; incurred_on: string; actor_name: string;
}
export interface Choice { id: number; label: string; description?: string }
export interface SupplyChoice extends Choice { unit: string; minimum: number | null; quantity: number | null }
export interface Stock {
  warehouse_id: number; supply_id: number; quantity: number; minimum: number;
  sku: string; name: string; unit: string; warehouse_name: string; area_name: string; area_id: number;
  last_movement_at: string | null;
}
export interface Movement {
  id: string; warehouse_id: number; supply_id: number; delta: number; balance: number; reason: string;
  created_at: string; area_id: number; area_name: string; warehouse_name: string; supply_name: string; sku: string; unit: string; actor_name: string;
}
export interface Dashboard {
  total_assets: number; available: number; loaned: number; maintenance: number; retired: number;
  open_tickets: number; in_progress_tickets: number; waiting_tickets: number; resolved_tickets: number; overdue_loans: number;
  low_stock: number; monthly_cost: string;
  response_overdue: number; resolution_overdue: number;
  recent_tickets: Pick<Ticket, 'id' | 'title' | 'area_name' | 'kind' | 'status' | 'priority' | 'created_at'>[];
}
export interface PageInfo { page: number; pageSize: number; total: number }
export interface Page<T> extends PageInfo { items: T[] }
export interface Report extends PageInfo { columns: string[]; rows: (string | number | null)[][] }

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function api<T>(path: string, options: {
  method?: 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal; keepalive?: boolean;
} = {}): Promise<T> {
  const multipart = options.body instanceof FormData ? options.body : null;
  const response = await fetch('/api' + path, {
    method: options.method ?? 'GET',
    headers: multipart ? { 'X-Ticket-Upload': '1' } : options.method ? { 'Content-Type': 'application/json' } : undefined,
    body: multipart ?? (options.method ? JSON.stringify(options.body ?? {}) : undefined),
    signal: options.signal,
    keepalive: options.keepalive,
  });
  if (response.status === 204) return undefined as T;
  const content = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !['/auth/login','/auth/me','/auth/browser-session'].includes(path)) {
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
export function useData<T>(path: string | null, version = 0): Load<T> {
  const key = (path ?? '') + ':' + version;
  const [result, setResult] = useState<{ key: string } & Load<T>>({ key: '', loading: true });
  useEffect(() => {
    setResult({ key, loading: !!path });
    if (!path) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      api<T>(path, { signal: controller.signal }).then(
        data => { if (!controller.signal.aborted) setResult({ key, data, loading: false }); },
        error => { if (!controller.signal.aborted) setResult({ key, error: errorText(error), loading: false }); },
      );
    });
    return () => controller.abort();
  }, [path, key]);
  return result.key === key ? result : { loading: !!path };
}

export function useSearchQuery(query: string) {
  const value = query.trim();
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 250);
    return () => window.clearTimeout(timer);
  }, [value]);
  return value === settled ? value : null;
}

type Params = Record<string, string | number | undefined | null>;
export function queryPath(path: string, params: Params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== '' && value != null) search.set(key, String(value));
  }
  return search.size ? path + '?' + search.toString() : path;
}

export function usePage<T extends PageInfo>(path: string, params: Params, version = 0) {
  const q = useSearchQuery(String(params.q ?? ''));
  const [pageSize, setPageSize] = useState(10);
  const key = queryPath(path, { ...params, q: String(params.q ?? '').trim(), pageSize });
  const [selection, setSelection] = useState({ key, page: 1 });
  if (selection.key !== key) setSelection({ key, page: 1 });
  const page = selection.key === key ? selection.page : 1;
  const load = useData<T>(q === null ? null : queryPath(path, { ...params, q, page, pageSize }), version);
  const setPage = (next: number) => setSelection({ key, page: next });
  return { load, setPage, pagination: { onPage: setPage, onPageSize: setPageSize } };
}

import type { TicketKind } from './api';

export const impactLabels = { low: 'Bajo', medium: 'Medio', high: 'Alto' };
export const ticketType = (kind: TicketKind) => kind === 'supply' ? 'Suministros' : 'Soporte';

export const labels: Record<string, string> = {
  available: 'Disponible', loaned: 'Prestado', maintenance: 'En reparación', retired: 'De baja',
  open: 'Nuevo', in_progress: 'En curso', waiting_user: 'Pendiente del solicitante',
  waiting_external: 'En espera externa', resolved: 'Resuelto', closed: 'Cerrado', support: 'Soporte', supply: 'Suministros', repair: 'Reparación',
  replacement: 'Cambio', other: 'Otro', low: 'Baja', normal: 'Normal', high: 'Alta', urgent: 'Urgente',
  admin: 'Administración', consultation: 'Consulta',
  general: 'General', network: 'Red y conectividad', software: 'Software', access: 'Accesos',
  staff: 'Registro TIC', portal: 'Portal de solicitudes',
  registered: 'Registro', updated: 'Actualización', transferred: 'Traslado', returned: 'Devolución',
  ticket_created: 'Ticket creado', repair_started: 'Reparación iniciada', repair_completed: 'Reparación terminada',
  cost_recorded: 'Costo registrado', equipment: 'Equipos', supplies: 'Suministros',
  csv: 'Archivo CSV', manual: 'Registro manual', overdue: 'Vencido', active: 'Activo', due_today: 'Vence hoy',
  returned_loan: 'Devuelto', low_stock: 'Stock bajo', sufficient: 'En stock',
};

const zone = 'America/Guayaquil';
const time = new Intl.DateTimeFormat('es-EC', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
const day = new Intl.DateTimeFormat('es-EC', { timeZone: 'UTC', dateStyle: 'medium' });
const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const currency = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });

export const dateTime = (value?: string | null) => value ? time.format(new Date(value)) : '—';
export const dateOnly = (value?: string | null) => value ? day.format(new Date(value + 'T00:00:00Z')) : '—';
export const today = () => isoDay.format(new Date());
export const money = (value: string | number) => currency.format(Number(value));

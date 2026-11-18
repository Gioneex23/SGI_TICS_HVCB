export const labels: Record<string, string> = {
  available: 'Disponible', loaned: 'Prestado', maintenance: 'En reparación', retired: 'De baja',
  open: 'Abierto', in_progress: 'En curso', resolved: 'Resuelto', support: 'Soporte', repair: 'Reparación',
  replacement: 'Cambio', other: 'Otro', low: 'Baja', normal: 'Normal', high: 'Alta', urgent: 'Urgente',
  admin: 'Administración', operator: 'Operación', viewer: 'Consulta',
  registered: 'Registro', updated: 'Actualización', transferred: 'Traslado', returned: 'Devolución',
  ticket_created: 'Ticket creado', repair_started: 'Reparación iniciada', repair_completed: 'Reparación terminada',
  cost_recorded: 'Costo registrado', equipment: 'Equipos', supplies: 'Suministros',
  csv: 'Archivo CSV', manual: 'Registro manual', overdue: 'Vencido', active: 'Activo',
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

export function matches(query: string, ...values: (string | null | undefined)[]) {
  const normal = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const search = normal(query.trim());
  return !search || values.some(value => value && normal(value).includes(search));
}

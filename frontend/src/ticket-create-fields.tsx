import { api } from './api';
import { Field } from './ui';

export type RequestType = 'support' | 'supply';
export const requestTypes = { support: 'Soporte', supply: 'Suministros' } as const;

export function TicketTypeField({ value, onChange }: { value: RequestType; onChange: (value: RequestType) => void }) {
  return <Field label="Tipo de solicitud"><select value={value} onChange={event => onChange(event.target.value as RequestType)}>
    {Object.entries(requestTypes).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
  </select></Field>;
}

export function TicketImageField() {
  return <Field label="Imagen de referencia (opcional)">
    <input type="file" name="image" accept="image/jpeg,image/png,image/webp" aria-describedby="ticket-image-formats" />
    <small id="ticket-image-formats">Una imagen JPG, PNG o WebP de hasta 2 MB.</small>
  </Field>;
}

export async function submitTicket(path: string, body: object, form: FormData) {
  const image = form.get('image');
  if (!(image instanceof File) || !image.name) return api(path, { method: 'POST', body });
  if (image.size === 0) throw new Error('Selecciona una imagen que tenga contenido.');
  if (image.size > 2 * 1024 * 1024) throw new Error('La imagen debe pesar hasta 2 MB.');
  const upload = new FormData();
  upload.append('ticket', JSON.stringify(body));
  upload.append('image', image);
  return api(path, { method: 'POST', body: upload });
}

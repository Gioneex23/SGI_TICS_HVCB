import { ClipboardCheck, MessageSquare, Ticket as TicketIcon, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { api, errorText, Page, TicketNotification, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime, labels } from './format';
import { LimitedTicketDetail, TicketDetail } from './ticket-detail';
import { Await, Empty, Message, Pagination } from './ui';

const icons = { message: MessageSquare, ticket: TicketIcon, status: ClipboardCheck, assignment: UserCheck };

export function NotificationsPage() {
  const { user, version, notifications } = useWorkspace();
  const [active, setActive] = useState<TicketNotification>();
  const [markError, setMarkError] = useState('');
  const { load, pagination } = usePage<Page<TicketNotification>>('/notifications', {}, version + notifications.revision);
  const portal = user.role === 'consultation';
  async function open(item: TicketNotification) {
    setActive(item);
    setMarkError('');
    if (item.read) return;
    try {
      await api(`/notifications/${item.id}/read`, { method: 'PATCH' });
      notifications.refresh();
    } catch (error) {
      setMarkError(errorText(error));
    }
  }
  return <section className="card">
    {markError && <Message>{markError}</Message>}
    <Await load={load}>{data => <>
      {data.items.length ? <ul className="notification-list">{data.items.map(item => {
        const Icon = icons[item.kind];
        const label = item.kind === 'status' ? 'Estado actualizado · ' + labels[item.event_status ?? item.status] :
          item.kind === 'assignment' ? 'Ticket clasificado y asignado' : item.kind === 'message' ? 'Nuevo mensaje' : 'Nuevo ticket';
        return <li key={item.id}>
          <button type="button" className={`notification-item${item.read ? '' : ' unread'}`} onClick={() => void open(item)}>
            <Icon size={21} aria-hidden="true" />
            <span><strong>{label} · #{item.ticket_id}</strong>
              <span>{item.title ?? 'Solicitud del área'}</span>
              {item.assignee_name && <span>Responsable · {item.assignee_name}</span>}</span>
            <span className="notification-time"><small>{dateTime(item.created_at)}</small>{!item.read && <small>Sin leer</small>}</span>
          </button>
        </li>;
      })}</ul> : <Empty label="No hay notificaciones para mostrar." />}
      <Pagination data={data} {...pagination} />
    </>}</Await>
    {active && (active.can_open
      ? <TicketDetail portal={portal} ticket={{ id: active.ticket_id, title: active.title ?? 'Solicitud', status: active.status }}
        initialTab={active.kind === 'message' ? 'chat' : 'overview'} close={() => setActive(undefined)} />
      : <LimitedTicketDetail ticket={{ ...active, id: active.ticket_id, created_at: active.ticket_created_at }}
        close={() => setActive(undefined)} />)}
  </section>;
}

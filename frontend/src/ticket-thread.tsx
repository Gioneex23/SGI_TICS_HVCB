import { FormEvent, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { errorText, Page, ThreadMessage, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime } from './format';
import { Await, Empty, Field, Message, Pagination } from './ui';

interface Acknowledgement { ok: boolean; error?: string; message?: ThreadMessage }

export function TicketThread({ ticketId, readOnly, onResumed }: {
  ticketId: number; readOnly: boolean; onResumed: () => void;
}) {
  const { user } = useWorkspace();
  const socket = useRef<Socket | null>(null);
  const outgoing = useRef<{ body: string; clientId: string } | null>(null);
  const busy = useRef(false);
  const [message, setMessage] = useState('');
  const [online, setOnline] = useState(false);
  const [sending, setSending] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [sendError, setSendError] = useState('');
  const [version, setVersion] = useState(0);
  const list = usePage<Page<ThreadMessage>>(`/ticket-messages/${ticketId}`, {}, version);

  useEffect(() => {
    const client = io({ path: '/api/ticket-chat', transports: ['websocket'], autoConnect: false });
    socket.current = client;
    let active = true;
    client.on('connect', async () => {
      try {
        const reply: Acknowledgement = await client.timeout(5000).emitWithAck('ticket:join', { ticketId });
        if (!active || !client.connected) return;
        if (!reply.ok) throw new Error(reply.error || 'No se pudo abrir la conversación.');
        setOnline(true);
        setConnectionError('');
        setVersion(current => current + 1);
      } catch (error) {
        if (active) { setOnline(false); setConnectionError(errorText(error)); }
      }
    });
    client.on('disconnect', () => { if (active) setOnline(false); });
    client.on('connect_error', () => {
      if (active) { setOnline(false); setConnectionError('No se pudo conectar al chat en tiempo real.'); }
    });
    client.on('ticket:message', (event: { message: ThreadMessage; resumed: boolean }) => {
      if (!active || event.message.ticket_id !== ticketId) return;
      setVersion(current => current + 1);
      if (event.resumed) onResumed();
    });
    queueMicrotask(() => { if (active) client.connect(); });
    return () => {
      active = false;
      socket.current = null;
      client.removeAllListeners();
      client.disconnect();
    };
  }, [ticketId, onResumed]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = socket.current;
    const body = message.trim();
    if (busy.current || !online || readOnly || !client || !body) return;
    busy.current = true;
    setSending(true);
    setSendError('');
    try {
      if (outgoing.current?.body !== body) outgoing.current = { body, clientId: crypto.randomUUID() };
      const reply: Acknowledgement = await client.timeout(6000).emitWithAck('ticket:send', { ticketId, ...outgoing.current });
      if (!reply.ok) throw new Error(reply.error || 'No se pudo enviar el mensaje.');
      outgoing.current = null;
      setMessage('');
      list.setPage(1);
      setVersion(current => current + 1);
    } catch (error) {
      setSendError(errorText(error));
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  return <div className="ticket-thread">
    <p className="form-note" role="status">{online ? 'Chat en tiempo real conectado' : 'Chat en tiempo real desconectado'}</p>
    {connectionError && <Message>{connectionError}</Message>}
    <Await load={list.load}>{data => <>
      {data.items.length ? <ol className="thread-messages" aria-label="Mensajes">
        {data.items.slice().reverse().map(row => <li className={row.author_id === user.id ? 'mine' : ''} key={row.id}>
          <strong>{row.author_id === user.id ? 'Tú' : row.author_name}</strong>
          <p>{row.body}</p><small>{dateTime(row.created_at)}</small>
        </li>)}
      </ol> : <Empty label="Aún no hay mensajes en esta solicitud." />}
      <Pagination data={data} onPage={list.setPage} />
    </>}</Await>
    {readOnly ? <p className="form-note">Para volver a escribir, reabre la solicitud.</p> : <form className="editor" onSubmit={send}>
      <Field label="Mensaje"><textarea value={message} onChange={event => setMessage(event.target.value)}
        maxLength={2000} required disabled={sending} /></Field>
      {sendError && <Message>{sendError}</Message>}
      <div className="form-actions"><button type="submit" className="button primary" disabled={!online || !message.trim() || sending}>
        <Send size={16} /> {sending ? 'Enviando…' : 'Enviar'}
      </button></div>
    </form>}
  </div>;
}

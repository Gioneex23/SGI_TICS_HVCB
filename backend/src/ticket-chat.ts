import { ConflictException, Controller, Get, HttpException, Injectable, Param, ParseIntPipe, UnauthorizedException } from '@nestjs/common';
import { ConnectedSocket, MessageBody, OnGatewayInit, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { CurrentUser, Roles, sessionHash, sessionUser, User } from './auth';
import { Database } from './database';
import { found, id, parse, text } from './validation';

const joinSchema = z.strictObject({ ticketId: id });
const sendSchema = joinSchema.extend({ body: text(2000), clientId: z.uuid() });
const roomName = (id: number) => 'ticket:' + id;
const mayChat = (user?: User): user is User => !!user && ['admin','consultation'].includes(user.role);

interface ThreadMessage {
  id: string;
  ticket_id: number;
  author_id: number;
  author_name: string;
  author_role: User['role'];
  body: string;
  created_at: Date;
}
interface ChatTicket { id: number; created_by: number; status: string }
interface SocketData { hash?: string; ticketId?: number }

@Injectable()
export class TicketChatService {
  constructor(private readonly db: Database) {}

  private ownerFilter(user: User) {
    if (!mayChat(user)) throw new UnauthorizedException('Inicia una sesión con acceso a solicitudes.');
    return user.role === 'consultation' ? user.id : null;
  }

  async access(ticketId: number, user: User) {
    return found((await this.db.rows<ChatTicket>(`SELECT id,created_by,status FROM tickets
      WHERE id=$1 AND ($2::int IS NULL OR (created_by=$2 AND area_id=$3))`,
      [ticketId,this.ownerFilter(user),user.area_id]))[0], 'El ticket');
  }

  async list(ticketId: number, user: User) {
    await this.access(ticketId,user);
    const items = await this.db.rows<ThreadMessage>(`SELECT m.id,m.ticket_id,m.author_id,u.name AS author_name,u.role AS author_role,m.body,m.created_at
      FROM ticket_messages m JOIN users u ON u.id=m.author_id JOIN tickets t ON t.id=m.ticket_id
      WHERE t.id=$1 AND ($2::int IS NULL OR (t.created_by=$2 AND t.area_id=$3))
      ORDER BY m.created_at,m.id`, [ticketId,this.ownerFilter(user),user.area_id]);
    return { items, total: items.length };
  }

  send(ticketId: number, body: string, clientId: string, user: User) {
    return this.db.transaction(async client => {
      const { rows: [ticket] } = await client.query<ChatTicket>(`SELECT id,created_by,status FROM tickets
        WHERE id=$1 AND ($2::int IS NULL OR (created_by=$2 AND area_id=$3)) FOR UPDATE`,
        [ticketId,this.ownerFilter(user),user.area_id]);
      found(ticket,'El ticket');
      const { rows: [existing] } = await client.query<ThreadMessage>(`SELECT id,ticket_id,author_id,body,created_at
        FROM ticket_messages WHERE ticket_id=$1 AND author_id=$2 AND client_id=$3`, [ticketId,user.id,clientId]);
      if (existing) return { message: { ...existing, author_name: user.name, author_role: user.role }, inserted: false, resumed: false };
      if (ticket.status === 'closed') throw new ConflictException('Reabre la solicitud antes de escribir.');
      const { rows: [saved] } = await client.query<ThreadMessage>(`INSERT INTO ticket_messages(ticket_id,author_id,client_id,body)
        VALUES ($1,$2,$3,$4) RETURNING id,ticket_id,author_id,body,created_at`, [ticketId,user.id,clientId,body]);
      await client.query(`INSERT INTO ticket_notifications(ticket_id,message_id,actor_id)
        VALUES ($1,$2,$3)`, [ticketId,saved.id,user.id]);
      const resumed = user.role === 'consultation' && ticket.status === 'waiting_user';
      if (resumed) {
        await client.query("UPDATE tickets SET status='in_progress' WHERE id=$1", [ticketId]);
        await client.query(`INSERT INTO ticket_history(ticket_id,actor_id,status,detail)
          VALUES ($1,$2,'in_progress','El solicitante respondió. Se reanudó la atención.')`, [ticketId,user.id]);
        await client.query(`INSERT INTO ticket_notifications(ticket_id,actor_id,ticket_status)
          VALUES ($1,$2,'in_progress')`, [ticketId,user.id]);
      }
      if (user.role !== 'consultation') {
        await client.query('UPDATE tickets SET first_response_at=$2 WHERE id=$1 AND first_response_at IS NULL',
          [ticketId,saved.created_at]);
      }
      return { message: { ...saved, author_name: user.name, author_role: user.role }, inserted: true, resumed };
    });
  }

  async activeSessions(ticketId: number, hashes: string[]) {
    const sessions = await this.db.rows<{ token_hash: string }>(`SELECT s.token_hash FROM sessions s
      JOIN users u ON u.id=s.user_id JOIN tickets t ON t.id=$1
      WHERE s.token_hash=ANY($2::text[]) AND s.expires_at>now() AND s.browser_entry_expires_at IS NULL
        AND (u.role='admin' OR (u.role='consultation' AND t.created_by=u.id AND t.area_id=u.area_id))`, [ticketId,hashes]);
    return new Set(sessions.map(session => session.token_hash));
  }
}

@Controller('ticket-messages')
@Roles('admin','consultation')
export class TicketChatController {
  constructor(private readonly chat: TicketChatService) {}

  @Get(':id')
  list(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) {
    return this.chat.list(id,user);
  }
}

@WebSocketGateway({
  path: '/api/ticket-chat',
  transports: ['websocket'],
  maxHttpBufferSize: 16_384,
  allowRequest: (request, done) => {
    try {
      const origin = new URL(request.headers.origin ?? '');
      done(null, ['http:','https:'].includes(origin.protocol) && origin.host === request.headers.host);
    } catch {
      done(null,false);
    }
  },
})
export class TicketChatGateway implements OnGatewayInit {
  @WebSocketServer()
  private server!: Server;

  constructor(private readonly db: Database, private readonly chat: TicketChatService) {}

  afterInit(server: Server) {
    server.use(async (socket, next) => {
      const hash = sessionHash(socket.handshake.headers.cookie);
      try {
        if (!mayChat(await sessionUser(this.db,hash))) return next(new Error('Sesión de soporte requerida.'));
        (socket.data as SocketData).hash = hash;
        next();
      } catch {
        next(new Error('No se pudo validar la sesión.'));
      }
    });
  }

  private async authenticate(socket: Socket) {
    const user = await sessionUser(this.db,(socket.data as SocketData).hash);
    if (!mayChat(user)) throw new UnauthorizedException('Tu sesión venció o no tiene acceso al chat.');
    return user;
  }

  @SubscribeMessage('ticket:join')
  async join(@ConnectedSocket() socket: Socket, @MessageBody() input: unknown) {
    try {
      const { ticketId } = parse(joinSchema,input);
      await this.chat.access(ticketId,await this.authenticate(socket));
      const data: SocketData = socket.data;
      if (data.ticketId && data.ticketId !== ticketId) await socket.leave(roomName(data.ticketId));
      await socket.join(roomName(ticketId));
      data.ticketId = ticketId;
      return { ok: true };
    } catch (error) {
      return this.rejected(error);
    }
  }

  @SubscribeMessage('ticket:send')
  async send(@ConnectedSocket() socket: Socket, @MessageBody() input: unknown) {
    try {
      const { ticketId, body, clientId } = parse(sendSchema,input);
      const user = await this.authenticate(socket);
      const room = roomName(ticketId);
      if (!socket.rooms.has(room)) return { ok: false, error: 'Abre la conversación antes de escribir.' };
      const saved = await this.chat.send(ticketId,body,clientId,user);
      if (saved.inserted) {
        const members = await this.server.in(room).fetchSockets();
        const active = await this.chat.activeSessions(ticketId,
          members.map(member => (member.data as SocketData).hash).filter((hash): hash is string => !!hash));
        for (const member of members) {
          const hash = (member.data as SocketData).hash;
          if (hash && active.has(hash)) member.emit('ticket:message', { message: saved.message, resumed: saved.resumed });
          else member.disconnect(true);
        }
      }
      return { ok: true, message: saved.message };
    } catch (error) {
      return this.rejected(error);
    }
  }

  private rejected(error: unknown) {
    return { ok: false, error: error instanceof HttpException ? error.message : 'No se pudo completar la operación.' };
  }
}

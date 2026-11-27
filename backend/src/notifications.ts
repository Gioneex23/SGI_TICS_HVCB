import { Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { Database } from './database';
import { dateFields, dateRange, dateSql, getPage, pageFields } from './listing';
import { found, parse } from './validation';

const notificationId = z.string().regex(/^[1-9]\d{0,18}$/).refine(value => BigInt(value) <= 9223372036854775807n);
const feedQuery = z.strictObject({ ...pageFields, ...dateFields });
const visibleFeed = `FROM ticket_notifications n JOIN tickets t ON t.id=n.ticket_id
  LEFT JOIN users assignee ON assignee.id=n.assignee_id
  LEFT JOIN ticket_notification_reads r ON r.notification_id=n.id AND r.user_id=$1
  WHERE r.dismissed_at IS NULL AND (
    ((n.ticket_status IS NOT NULL OR n.assignee_id IS NOT NULL)
      AND $2::boolean AND t.created_by=$1 AND t.area_id=$3::int)
    OR (n.ticket_status IS NULL AND n.assignee_id IS NULL AND n.actor_id<>$1 AND t.status<>'closed'
      AND (NOT $2 OR (t.area_id=$3 AND (t.created_by=$1 OR (n.message_id IS NULL AND t.status<>'resolved'))))
      AND ($2 OR n.message_id IS NOT NULL OR (t.status='open' AND NOT EXISTS (
        SELECT 1 FROM ticket_history h WHERE h.ticket_id=t.id AND h.status<>'open'
      )))
      AND (n.message_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM ticket_messages reply
        WHERE reply.ticket_id=n.ticket_id AND reply.author_id=$1 AND reply.id>n.message_id
      )))
  )`;

@Controller('notifications')
@Roles('admin','consultation')
export class NotificationsController {
  constructor(private readonly db: Database) {}

  @Get()
  list(@CurrentUser() user: User, @Query() query: unknown) {
    const { page, pageSize, ...range } = parse(feedQuery, query);
    return getPage(this.db, `SELECT n.id,n.ticket_id,n.created_at,
      CASE WHEN n.assignee_id IS NOT NULL THEN 'assignment' WHEN n.ticket_status IS NOT NULL THEN 'status'
        WHEN n.message_id IS NULL THEN 'ticket' ELSE 'message' END AS kind,
      n.ticket_status AS event_status,assignee.name AS assignee_name,
      (r.notification_id IS NOT NULL) AS read,t.status,t.category,t.priority,
      t.created_at AS ticket_created_at,t.estimated_resolution_on::text AS estimated_resolution_on,
      (NOT $2 OR t.created_by=$1) AS can_open,
      CASE WHEN NOT $2 OR t.created_by=$1 THEN t.title END AS title
      ${visibleFeed} AND ${dateSql('n.created_at',4)}`, 'n.created_at DESC,n.id DESC',
      [user.id,user.role === 'consultation',user.area_id,...dateRange(range)], { page, pageSize });
  }

  @Get('unread')
  async unread(@CurrentUser() user: User, @Query('after') requested: unknown) {
    const after = parse(z.union([notificationId,z.literal('0')]).optional(),requested);
    const [result] = await this.db.rows(`SELECT count(*)::int AS count,max(n.id)::text AS latest_id,
      count(*) FILTER (WHERE n.id>$4::bigint)::int AS new_count ${visibleFeed} AND r.notification_id IS NULL`,
      [user.id,user.role === 'consultation',user.area_id,after ?? null]);
    return result;
  }

  @Post('clear-completed')
  @HttpCode(200)
  async clearCompleted(@CurrentUser() user: User) {
    const [result] = await this.db.rows<{ cleared: number }>(`WITH dismissed AS (
      INSERT INTO ticket_notification_reads(user_id,notification_id,dismissed_at)
      SELECT $1,n.id,now() ${visibleFeed} AND t.status IN ('resolved','closed')
      ON CONFLICT (user_id,notification_id) DO UPDATE SET dismissed_at=excluded.dismissed_at
        WHERE ticket_notification_reads.dismissed_at IS NULL
      RETURNING 1
    ) SELECT count(*)::int AS cleared FROM dismissed`, [user.id,user.role === 'consultation',user.area_id]);
    return result;
  }

  @Patch(':id/read')
  async markRead(@CurrentUser() user: User, @Param('id') input: string) {
    const id = parse(notificationId,input);
    const [result] = await this.db.rows(`WITH visible AS (
      SELECT n.id ${visibleFeed} AND n.id=$4::bigint
    ), marked AS (
      INSERT INTO ticket_notification_reads(user_id,notification_id)
      SELECT $1,id FROM visible ON CONFLICT DO NOTHING
    ) SELECT id FROM visible`, [user.id,user.role === 'consultation',user.area_id,id]);
    return found(result,'La notificación');
  }
}

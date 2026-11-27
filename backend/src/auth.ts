import {
  Body, CanActivate, Controller, createParamDecorator, Delete, ExecutionContext, ForbiddenException, Get,
  HttpCode, HttpException, Injectable, Param, ParseIntPipe, Patch, Post, Query, Redirect, Req, Res, SetMetadata,
  UnauthorizedException, BadRequestException, ConflictException, UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import passwords = require('../security/password.cjs');
import { Database } from './database';
import { dateFields, dateRange, dateSql, getPage, listQuery, normalizeSearch, searchSql } from './listing';
import { cedula, deleteConfirmation, email, found, id, parse, password, Role, roles, text } from './validation';

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  area_id: number | null;
}

const SESSION_COOKIE = 'hvc_session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const BROWSER_ENTRY_MS = 90_000;
const RELOAD_WINDOW_MS = 60_000;
const SESSION_KEY = randomBytes(32);
const DUMMY_HASH = '0'.repeat(32) + ':' + '0'.repeat(128);
const tokenHash = (token: string) => createHmac('sha256',SESSION_KEY).update(token).digest('hex');
const pageLogoutGuard = (hash: string) => createHmac('sha256',SESSION_KEY).update('page-logout:' + hash).digest('hex');

function cookieToken(cookie?: string) {
  return cookie?.match(/(?:^|;\s*)hvc_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

export function sessionHash(cookie?: string) {
  const token = cookieToken(cookie);
  return token && tokenHash(token);
}

export async function sessionUser(db: Database, hash?: string) {
  if (!hash) return undefined;
  const [user] = await db.rows<User>(`SELECT u.id,u.email,u.name,u.role,u.area_id
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>now()
      AND s.browser_entry_expires_at IS NULL AND s.browser_departed_at IS NULL`, [hash]);
  return user;
}

const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production'
    || process.env.COOKIE_SECURE === 'true',
  path: '/api',
};

export const Public = () => SetMetadata('public', true);
export const Roles = (...allowed: Role[]) => SetMetadata('roles', allowed);
export const CurrentUser = createParamDecorator((_, ctx: ExecutionContext) =>
  ctx.switchToHttp().getRequest<Request & { user: User }>().user);

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly db: Database, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    if (context.getType() !== 'http') return true;
    const route = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', route)) return true;
    const request = context.switchToHttp().getRequest<Request & { user?: User }>();
    const hash = sessionHash(request.headers.cookie);
    if (!hash) throw new UnauthorizedException('Inicia sesión.');
    const user = await sessionUser(this.db, hash);
    if (!user) {
      context.switchToHttp().getResponse<Response>().clearCookie(SESSION_COOKIE,cookieOptions);
      throw new UnauthorizedException('Tu sesión venció. Inicia sesión de nuevo.');
    }
    const allowed = this.reflector.getAllAndOverride<Role[]>('roles', route);
    if (allowed ? !allowed.includes(user.role) : user.role !== 'admin') {
      throw new ForbiddenException('No tienes permiso para esta acción.');
    }
    request.user = user;
    return true;
  }
}

const loginSchema = z.strictObject({ email, password: z.string().min(1).max(128) });
const userSchema = z.strictObject({ email, name: text(120), cedula, password, role: roles, area_id: id.nullish() });
const userUpdate = userSchema.extend({ password: password.optional(), cedula: cedula.optional() });
const consultationArea = z.strictObject({ area_id: id });

@Controller('auth')
export class AuthController {
  private readonly attempts = new Map<string, number>();
  private resetAt = 0;

  constructor(private readonly db: Database) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.authenticate(body,request,response);
  }

  @Public()
  @Post('sign-in')
  @Redirect('/',303)
  async signIn(@Body() body: unknown, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    if (!request.is('application/x-www-form-urlencoded')) {
      throw new UnsupportedMediaTypeException('Abre el formulario de inicio de sesión.');
    }
    const site = request.get('Sec-Fetch-Site');
    const origin = request.get('Origin');
    const host = request.get('Host');
    const sameOrigin = site ? site === 'same-origin' : !!host && (origin === `http://${host}` || origin === `https://${host}`);
    if (!sameOrigin) throw new ForbiddenException('Abre el formulario desde este sitio.');

    try {
      await this.authenticate(body,request,response,true);
      return { url: '/' };
    } catch (error) {
      if (error instanceof HttpException) {
        const status = error.getStatus();
        if (status === 429) return { url: '/?acceso=espera' };
        if (status === 400 || status === 401) return { url: '/?acceso=invalido' };
      }
      throw error;
    }
  }

  private async authenticate(body: unknown, request: Request, response: Response, browser = false) {
    const now = Date.now();
    if (now >= this.resetAt) {
      this.attempts.clear();
      this.resetAt = now + 60_000;
    }
    const address = request.ip ?? 'local';
    const count = this.attempts.get(address) ?? 0;
    if (count >= 12) throw new HttpException('Demasiados intentos. Espera un minuto.', 429);
    this.attempts.set(address, count + 1);

    const input = parse(loginSchema, body);
    const [account] = await this.db.rows<User & { password_hash: string }>(
      'SELECT id,email,name,role,area_id,password_hash FROM users WHERE email=$1', [input.email]);
    const valid = await passwords.verifyPassword(input.password, account?.password_hash ?? DUMMY_HASH);
    if (!valid || !account) throw new UnauthorizedException('Correo o contraseña incorrectos.');
    const token = randomBytes(32).toString('hex');
    const previous = sessionHash(request.headers.cookie);
    await this.db.transaction(async client => {
      await client.query(`DELETE FROM sessions WHERE expires_at <= now() OR browser_entry_expires_at <= now()
        OR browser_departed_at <= $2 OR token_hash = $1`, [previous ?? null,new Date(now - RELOAD_WINDOW_MS)]);
      await client.query(`INSERT INTO sessions(token_hash,user_id,expires_at,browser_entry_expires_at)
        VALUES ($1,$2,$3,$4)`, [tokenHash(token),account.id,new Date(now + SESSION_MS),
        browser ? new Date(Date.now() + BROWSER_ENTRY_MS) : null]);
    });
    response.cookie(SESSION_COOKIE, token, cookieOptions);
    return { id: account.id, email: account.email, name: account.name, role: account.role, area_id: account.area_id };
  }

  @Public()
  @Post('browser-session')
  @HttpCode(200)
  async openBrowserSession(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body('reload_guard') reloadGuard: unknown) {
    const hash = sessionHash(request.headers.cookie);
    if (!hash) throw new UnauthorizedException('Inicia sesión.');
    const nextToken = reloadGuard === pageLogoutGuard(hash) ? randomBytes(32).toString('hex') : null;
    const nextHash = nextToken ? tokenHash(nextToken) : null;
    const user = await this.db.transaction(async client => {
      const { rows: [account] } = await client.query<User>(`UPDATE sessions s
        SET browser_entry_expires_at=NULL,browser_departed_at=NULL,token_hash=coalesce($2::text,s.token_hash)
        FROM users u WHERE s.user_id=u.id AND s.token_hash=$1 AND s.expires_at>now()
          AND CASE WHEN $2::text IS NULL THEN s.browser_entry_expires_at>now()
            ELSE s.browser_entry_expires_at IS NULL AND (s.browser_departed_at IS NULL OR s.browser_departed_at>$3) END
        RETURNING u.id,u.email,u.name,u.role,u.area_id`,[hash,nextHash,new Date(Date.now() - RELOAD_WINDOW_MS)]);
      if (!account) await client.query('DELETE FROM sessions WHERE token_hash=$1',[hash]);
      return account;
    });
    if (user) {
      if (nextToken) response.cookie(SESSION_COOKIE,nextToken,cookieOptions);
      return { ...user, logout_guard: pageLogoutGuard(nextHash ?? hash) };
    }
    response.clearCookie(SESSION_COOKIE,cookieOptions);
    throw new UnauthorizedException('Inicia sesión.');
  }

  @Public()
  @Post('browser-session/depart')
  @HttpCode(204)
  async departBrowserSession(@Req() request: Request, @Body('guard') guard: unknown) {
    const hash = sessionHash(request.headers.cookie);
    if (!hash || guard !== pageLogoutGuard(hash)) return;
    await this.db.rows(`UPDATE sessions SET browser_departed_at=now()
      WHERE token_hash=$1 AND browser_entry_expires_at IS NULL AND browser_departed_at IS NULL`,[hash]);
  }

  @Get('me')
  @Roles('admin','consultation')
  me(@CurrentUser() user: User) {
    return user;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body('guard') guard: unknown) {
    const hash = sessionHash(request.headers.cookie);
    if (guard !== undefined && (!hash || guard !== pageLogoutGuard(hash))) return;
    if (hash) await this.db.rows('DELETE FROM sessions WHERE token_hash = $1', [hash]);
    if (guard === undefined) response.clearCookie(SESSION_COOKIE,cookieOptions);
  }
}

@Controller('users')
@Roles('admin')
export class UsersController {
  constructor(private readonly db: Database) {}

  @Get()
  list(@Query() query: unknown) {
    const { page, pageSize, q, ...range } = parse(listQuery.extend(dateFields), query);
    return getPage(this.db, `SELECT u.id,u.email,u.name,u.cedula,u.role,u.area_id,u.created_at,a.name AS area_name
      FROM users u LEFT JOIN areas a ON a.id=u.area_id WHERE ${searchSql(1,'u.email','u.name','u.cedula','a.name')}
      AND ${dateSql('u.created_at',2)}`, 'u.name,u.id', [normalizeSearch(q),...dateRange(range)], { page, pageSize });
  }

  @Post()
  async create(@Body() body: unknown) {
    const { email, name, cedula, password, role, area_id } = parse(userSchema, body);
    if (role === 'consultation' && !area_id) throw new BadRequestException('Selecciona el área del usuario de consulta.');
    const [user] = await this.db.rows(`INSERT INTO users(email,name,cedula,password_hash,role,area_id)
      VALUES ($1,$2,$3,$4,$5::varchar,CASE WHEN $5::varchar='admin' THEN (SELECT id FROM areas WHERE is_tic) ELSE $6 END)
      RETURNING id,email,name,cedula,role,area_id`,
      [email,name,cedula,await passwords.hashPassword(password),role,area_id ?? null]);
    return user;
  }

  @Patch(':id')
  async update(@Param('id',ParseIntPipe) userId: number, @Body() body: unknown) {
    const input = parse(userUpdate, body);
    const passwordHash = input.password ? await passwords.hashPassword(input.password) : null;
    const areaId = input.area_id ?? null;
    return this.db.transaction(async client => {
      // Serialize edits that could leave the system without an administrator.
      const { rowCount: admins } = await client.query("SELECT id FROM users WHERE role='admin' ORDER BY id FOR UPDATE");
      const { rows: [existing] } = await client.query<Pick<User,'role' | 'area_id'>>(
        'SELECT role,area_id FROM users WHERE id=$1 FOR UPDATE', [userId]);
      const current = found(existing,'El usuario');
      if (input.role === 'consultation' && areaId === null && (current.role !== 'consultation' || current.area_id !== null)) {
        throw new BadRequestException('Selecciona el área del usuario de consulta.');
      }
      if (current.role === 'admin' && input.role !== 'admin' && admins === 1) {
        throw new ConflictException('El sistema debe conservar al menos una cuenta de administración.');
      }
      if (current.role === 'admin' && input.role === 'consultation') {
        const { rowCount } = await client.query(
          "SELECT 1 FROM tickets WHERE assigned_to=$1 AND status NOT IN ('resolved','closed') LIMIT 1", [userId]);
        if (rowCount) throw new ConflictException('Reasigna los tickets activos antes de cambiar este perfil.');
      }
      const { rows: [updated] } = await client.query<User>(`UPDATE users
        SET email=$2,name=$3,role=$4::varchar,area_id=CASE WHEN $4::varchar='admin' THEN (SELECT id FROM areas WHERE is_tic) ELSE $5 END,
          password_hash=coalesce($6,password_hash),cedula=coalesce($7,cedula)
        WHERE id=$1 RETURNING id,email,name,cedula,role,area_id`,
        [userId,input.email,input.name,input.role,areaId,passwordHash,input.cedula ?? null]);
      if (input.role !== current.role || passwordHash) await client.query('DELETE FROM sessions WHERE user_id=$1',[userId]);
      return updated;
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async deleteUser(@Param('id',ParseIntPipe) userId: number, @Body() body: unknown) {
    parse(deleteConfirmation,body);
    await this.db.transaction(async client => {
      const { rows: admins } = await client.query<{ id: number }>("SELECT id FROM users WHERE role='admin' ORDER BY id FOR UPDATE");
      const { rows: [target] } = await client.query<Pick<User,'role'>>('SELECT role FROM users WHERE id=$1 FOR UPDATE', [userId]);
      if (found(target,'El usuario').role === 'admin' && admins.every(admin => admin.id === userId)) {
        throw new ConflictException('El sistema debe conservar al menos una cuenta de administración.');
      }
      await client.query('DELETE FROM users WHERE id=$1', [userId]);
    });
  }

  @Patch(':id/area')
  async changeArea(@Param('id',ParseIntPipe) userId: number, @Body() body: unknown) {
    const { area_id } = parse(consultationArea, body);
    return found((await this.db.rows(`UPDATE users SET area_id=$2 WHERE id=$1 AND role='consultation'
      RETURNING id,area_id`, [userId,area_id]))[0], 'El usuario de consulta');
  }
}

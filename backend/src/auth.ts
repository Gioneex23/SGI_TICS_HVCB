import {
  Body, CanActivate, Controller, createParamDecorator, ExecutionContext, ForbiddenException, Get,
  HttpCode, HttpException, Injectable, Post, Query, Req, Res, SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import passwords = require('../security/password.cjs');
import { Database } from './database';
import { getPage, listQuery, normalizeSearch, searchSql } from './listing';
import { email, parse, password, Role, roles, text } from './validation';

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
}

const SESSION_COOKIE = 'hvc_session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const DUMMY_HASH = '0'.repeat(32) + ':' + '0'.repeat(128);
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

function cookieToken(cookie?: string) {
  return cookie?.match(/(?:^|;\s*)hvc_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

export function sessionHash(cookie?: string) {
  const token = cookieToken(cookie);
  return token && tokenHash(token);
}

export async function sessionUser(db: Database, hash?: string) {
  if (!hash) return undefined;
  const [user] = await db.rows<User>(`SELECT u.id,u.email,u.name,u.role
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()`, [hash]);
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
    if (!user) throw new UnauthorizedException('Tu sesión venció. Inicia sesión de nuevo.');
    const allowed = this.reflector.getAllAndOverride<Role[]>('roles', route);
    if (allowed ? !allowed.includes(user.role) : user.role === 'requester') {
      throw new ForbiddenException('No tienes permiso para esta acción.');
    }
    request.user = user;
    return true;
  }
}

const loginSchema = z.strictObject({ email, password: z.string().min(1).max(128) });
const userSchema = z.strictObject({ email, name: text(120), password, role: roles });

@Controller('auth')
export class AuthController {
  private readonly attempts = new Map<string, number>();
  private resetAt = 0;

  constructor(private readonly db: Database) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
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
      'SELECT id, email, name, role, password_hash FROM users WHERE email = $1', [input.email]);
    const valid = await passwords.verifyPassword(input.password, account?.password_hash ?? DUMMY_HASH);
    if (!valid || !account) throw new UnauthorizedException('Correo o contraseña incorrectos.');
    const token = randomBytes(32).toString('hex');
    const previous = sessionHash(request.headers.cookie);
    await this.db.transaction(async client => {
      await client.query('DELETE FROM sessions WHERE expires_at <= now() OR token_hash = $1',
        [previous ?? null]);
      await client.query('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1,$2,$3)',
        [tokenHash(token), account.id, new Date(now + SESSION_MS)]);
    });
    response.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS });
    return { id: account.id, email: account.email, name: account.name, role: account.role };
  }

  @Get('me')
  @Roles('admin','operator','viewer','requester')
  me(@CurrentUser() user: User) {
    return user;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const hash = sessionHash(request.headers.cookie);
    if (hash) await this.db.rows('DELETE FROM sessions WHERE token_hash = $1', [hash]);
    response.clearCookie(SESSION_COOKIE, cookieOptions);
  }
}

@Controller('users')
@Roles('admin')
export class UsersController {
  constructor(private readonly db: Database) {}

  @Get()
  list(@Query() query: unknown) {
    const { page, q } = parse(listQuery, query);
    return getPage(this.db, `SELECT id,email,name,role FROM users WHERE ${searchSql(1,'email','name')}`,
      'name,id', [normalizeSearch(q)], page);
  }

  @Post()
  async create(@Body() body: unknown) {
    const { email, name, password, role } = parse(userSchema, body);
    const [user] = await this.db.rows(`INSERT INTO users(email, name, password_hash, role)
      VALUES ($1,$2,$3,$4) RETURNING id, email, name, role`, [email, name, await passwords.hashPassword(password), role]);
    return user;
  }
}

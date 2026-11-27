import 'reflect-metadata';
import { ArgumentsHost, BadRequestException, Catch, ConflictException } from '@nestjs/common';
import { BaseExceptionFilter, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';

@Catch()
class DatabaseErrorFilter extends BaseExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    if (code === '23505') {
      const constraint = (error as { constraint?: string }).constraint;
      error = new ConflictException(constraint === 'users_cedula_key' ? 'Esta cédula ya está registrada.' :
        'Ya existe un registro con ese código o vínculo.');
    }
    if (code === '23503' && host.switchToHttp().getRequest<import('express').Request>().method === 'DELETE') {
      error = new ConflictException('El registro está vinculado a otros datos. Revisa sus vínculos antes de eliminarlo.');
    } else if (['23503', '23514', '22003'].includes(String(code))) {
      error = new BadRequestException('Los datos no cumplen las reglas del registro o su relación no existe.');
    }
    super.catch(error, host);
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  app.useGlobalFilters(new DatabaseErrorFilter(app.getHttpAdapter()));
  app.useBodyParser('json', { limit: '512kb' });
  app.use(helmet({
    strictTransportSecurity: process.env.COOKIE_SECURE === 'true',
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
  }));
  app.use('/api', (req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => {
    res.set('Cache-Control', 'no-store');
    const loginForm = req.method === 'POST' && req.path === '/auth/sign-in' && req.is('application/x-www-form-urlencoded');
    const ticketUpload = req.method === 'POST' && /^\/(?:portal\/)?tickets\/?$/.test(req.path) &&
      req.is('multipart/form-data') && req.get('X-Ticket-Upload') === '1';
    if (['POST', 'PATCH', 'DELETE'].includes(req.method) && !req.is('application/json') && !loginForm && !ticketUpload) {
      res.status(415).json({ message: 'Envía los datos en formato application/json.' });
      return;
    }
    next();
  });
  await app.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1');
}

void bootstrap();

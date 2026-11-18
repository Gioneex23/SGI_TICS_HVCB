import 'reflect-metadata';
import { ArgumentsHost, BadRequestException, Catch, ConflictException } from '@nestjs/common';
import { BaseExceptionFilter, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import helmet from 'helmet';
import { AppModule } from './app.module';

@Catch()
class DatabaseErrorFilter extends BaseExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    if (code === '23505') error = new ConflictException('Ya existe un registro con ese código o vínculo.');
    if (['23503', '23514', '22003'].includes(String(code))) {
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
    if (['POST', 'PATCH'].includes(req.method) && !req.is('application/json')) {
      res.status(415).json({ message: 'Envía los datos en formato application/json.' });
      return;
    }
    next();
  });
  const webRoot = resolve(__dirname, '../../web/dist');
  if (existsSync(resolve(webRoot, 'index.html'))) app.useStaticAssets(webRoot);
  await app.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1');
}

void bootstrap();

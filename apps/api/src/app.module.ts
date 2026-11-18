import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController, Public, SessionGuard, UsersController } from './auth';
import { CatalogController } from './catalog';
import { Database } from './database';
import { AssetsController, LoansController } from './inventory';
import { DashboardController, ReportsController } from './reports';
import { CostsController, TicketsController } from './support';
import { WarehouseController } from './warehouse';

@Controller('health')
class HealthController {
  constructor(private readonly db: Database) {}

  @Public()
  @Get()
  async check() {
    try {
      await this.db.rows('SELECT 1 FROM schema_migrations LIMIT 1');
    } catch {
      throw new ServiceUnavailableException('PostgreSQL no está listo.');
    }
    return { status: 'ok' };
  }
}

@Module({
  controllers: [
    HealthController, AuthController, UsersController, CatalogController, AssetsController, LoansController,
    TicketsController, CostsController, WarehouseController, DashboardController, ReportsController,
  ],
  providers: [Database, { provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}

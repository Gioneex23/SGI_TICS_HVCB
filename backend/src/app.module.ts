import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController, Public, SessionGuard, UsersController } from './auth';
import { CatalogController } from './catalog';
import { Database } from './database';
import { AssetsController, LoansController } from './inventory';
import { NotificationsController } from './notifications';
import { DashboardController, ReportsController } from './reports';
import { CostsController } from './support';
import { PortalTicketsController, TicketsController, TicketService } from './tickets';
import { TicketChatController, TicketChatGateway, TicketChatService } from './ticket-chat';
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
    TicketsController, PortalTicketsController, TicketChatController, NotificationsController, CostsController,
    WarehouseController, DashboardController, ReportsController,
  ],
  providers: [Database, TicketService, TicketChatService, TicketChatGateway, { provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}

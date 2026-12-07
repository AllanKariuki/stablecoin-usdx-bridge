import { Module } from '@nestjs/common';
import { QuotesModule } from '../quotes/quotes.module';
import { RatesModule } from '../rates/rates.module';
import { OrdersController } from './orders.controller';
import { OrdersExecutor } from './orders.executor';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

@Module({
  imports: [RatesModule, QuotesModule],
  controllers: [OrdersController],
  providers: [OrdersRepository, OrdersService, OrdersExecutor],
})
export class OrdersModule {}

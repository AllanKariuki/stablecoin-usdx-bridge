import { Module } from '@nestjs/common';
import { ReserveTargetsRepository } from './reserve-targets.repository';
import { PublicReservesController } from './public-reserves.controller';
import { ReservesController } from './reserves.controller';

@Module({
  controllers: [ReservesController, PublicReservesController],
  providers: [ReserveTargetsRepository],
  exports: [ReserveTargetsRepository],
})
export class ReservesModule {}

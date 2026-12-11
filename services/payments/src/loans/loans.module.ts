import { Module } from '@nestjs/common';
import { KycGate } from '@damp/nest-platform';
import { LoansController } from './loans.controller';
import { LoansPoller } from './loans.poller';
import { LoansRepository } from './loans.repository';
import { LoansService } from './loans.service';

@Module({
  controllers: [LoansController],
  providers: [LoansRepository, LoansService, LoansPoller, KycGate],
})
export class LoansModule {}

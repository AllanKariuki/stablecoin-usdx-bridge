import { Module } from '@nestjs/common';
import { IntentsModule } from '../intents/intents.module';
import { ScheduledController } from './scheduled.controller';
import { ScheduledPoller } from './scheduled.poller';
import { ScheduledRepository } from './scheduled.repository';
import { ScheduledService } from './scheduled.service';

@Module({
  imports: [IntentsModule],
  controllers: [ScheduledController],
  providers: [ScheduledRepository, ScheduledService, ScheduledPoller],
})
export class ScheduledModule {}

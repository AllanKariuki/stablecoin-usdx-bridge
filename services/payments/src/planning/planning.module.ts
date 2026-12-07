import { Module } from '@nestjs/common';
import { IntentsModule } from '../intents/intents.module';
import { PlanningController } from './planning.controller';
import { PlanningRepository } from './planning.repository';
import { PlanningService } from './planning.service';

@Module({
  imports: [IntentsModule],
  controllers: [PlanningController],
  providers: [PlanningRepository, PlanningService],
})
export class PlanningModule {}

import { Module } from '@nestjs/common';
import { PartiesModule } from '../parties/parties.module';
import { MeController } from './me.controller';
import { MeRepository } from './me.repository';

@Module({
  imports: [PartiesModule],
  controllers: [MeController],
  providers: [MeRepository],
})
export class MeModule {}

import { Global, Module } from '@nestjs/common';
import { IntentsModule } from '../intents/intents.module';
import { MerchantsController } from './merchants.controller';
import { MerchantsRepository } from './merchants.repository';

// @Global because IntentsService needs the repository and IntentsModule can't
// import this module back (this one imports it for IntentsService).
@Global()
@Module({
  imports: [IntentsModule],
  controllers: [MerchantsController],
  providers: [MerchantsRepository],
  exports: [MerchantsRepository],
})
export class MerchantsModule {}

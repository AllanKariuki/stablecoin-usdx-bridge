import { Global, Module } from '@nestjs/common';
import { PricingClient } from './pricing.client';

// ServiceTokenClient comes from the global CoreLedgerModule.
@Global()
@Module({
  providers: [PricingClient],
  exports: [PricingClient],
})
export class PricingModule {}

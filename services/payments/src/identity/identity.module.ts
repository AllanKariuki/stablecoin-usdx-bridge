import { Global, Module } from '@nestjs/common';
import { IdentityClient } from './identity.client';

// ServiceTokenClient comes from the global CoreLedgerModule.
@Global()
@Module({
  providers: [IdentityClient],
  exports: [IdentityClient],
})
export class IdentityModule {}

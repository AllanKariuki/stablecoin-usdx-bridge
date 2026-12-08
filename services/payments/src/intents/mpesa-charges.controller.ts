import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { decimalsFor, toScaled } from '../money/money';
import { MpesaCharges } from './mpesa-charges.service';

/** What the portal shows on a top-up or withdrawal confirm step before the customer commits. */
@Controller('mpesa')
export class MpesaChargesController {
  constructor(private readonly charges: MpesaCharges) {}

  @Get('charges')
  async get(@CurrentUser() partyId: string, @Query('direction') direction: string, @Query('amount') amount: string) {
    if (direction !== 'deposit' && direction !== 'withdrawal') throw new BadRequestException('direction must be deposit or withdrawal');
    try {
      if (toScaled(amount ?? '', decimalsFor('KES')) <= 0n) throw new Error('amount must be greater than zero');
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'invalid amount');
    }
    const { fee, waived } = await this.charges.preview(direction, amount, partyId);
    return {
      fee,
      currency: 'KES',
      note: waived
        ? 'Launch offer: the M-Pesa charge on your first withdrawal is waived'
        : "Safaricom's fee, passed on at cost. DAMP adds nothing",
    };
  }
}

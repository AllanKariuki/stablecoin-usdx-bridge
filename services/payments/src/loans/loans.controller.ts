import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { AuditContext, AuditRequest } from '@damp/nest-platform';
import { CurrentUser, IdempotencyKey } from '../auth/current-user.decorator';
import { LoansService } from './loans.service';

/** Route order matters: the fixed paths are declared before `:loanId`. */
@Controller('loans')
export class LoansController {
  constructor(private readonly service: LoansService) {}

  @Get('products')
  products() {
    return this.service.products();
  }

  @Get('credit-score')
  creditScore(@CurrentUser() partyId: string) {
    return this.service.creditScore(partyId);
  }

  @Get('preview')
  preview(@Query('productId') productId?: string, @Query('amount') amount?: string, @Query('termMonths') termMonths?: string) {
    return this.service.preview(productId ?? '', amount ?? '', Number(termMonths));
  }

  @Post('applications')
  apply(
    @CurrentUser() partyId: string,
    @Body() body: { productId?: string; amount?: string; termMonths?: number; walletId?: string },
    @AuditContext() audit: AuditRequest = {},
  ) {
    return this.service.apply(partyId, body, audit);
  }

  @Get('review')
  review(@Query('status') status?: string) {
    return this.service.review(status);
  }

  @Get('book')
  book() {
    return this.service.book();
  }

  @Get()
  list(@CurrentUser() partyId: string) {
    return this.service.list(partyId);
  }

  @Get(':loanId')
  get(@CurrentUser() partyId: string, @Param('loanId') loanId: string) {
    return this.service.get(partyId, loanId);
  }

  @Post(':loanId/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() partyId: string, @Param('loanId') loanId: string, @AuditContext() audit: AuditRequest = {}) {
    return this.service.cancel(partyId, loanId, audit);
  }

  @Post(':loanId/repay')
  @HttpCode(200)
  repay(
    @CurrentUser() partyId: string,
    @IdempotencyKey() key: string,
    @Param('loanId') loanId: string,
    @Body() body: { amount?: string },
    @AuditContext() audit: AuditRequest = {},
  ) {
    return this.service.repay(partyId, loanId, body?.amount ?? '', key, audit);
  }

  @Post(':loanId/approve')
  @HttpCode(200)
  approve(@CurrentUser() staff: string, @Param('loanId') loanId: string, @AuditContext() audit: AuditRequest = {}) {
    return this.service.approve(staff, loanId, audit);
  }

  @Post(':loanId/decline')
  @HttpCode(200)
  decline(@CurrentUser() staff: string, @Param('loanId') loanId: string, @Body() body: { note?: string }, @AuditContext() audit: AuditRequest = {}) {
    return this.service.decline(staff, loanId, body?.note, audit);
  }

  @Post(':loanId/write-off')
  @HttpCode(200)
  writeOff(@CurrentUser() staff: string, @Param('loanId') loanId: string, @AuditContext() audit: AuditRequest = {}) {
    return this.service.writeOff(staff, loanId, audit);
  }
}

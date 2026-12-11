import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupportService } from './support.service';

/**
 * Support tickets. Permission (support:write:own vs support:manage) is
 * enforced at the gateway's route table; these handlers trust the route they
 * were reached by and scope customer routes to the caller's own party.
 */
@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  // --- Customer -----------------------------------------------------------

  @Get('tickets')
  listOwn(@CurrentUser() partyId: string) {
    return this.support.listOwn(partyId);
  }

  @Post('tickets')
  create(
    @CurrentUser() partyId: string,
    @Body() body: { subject: string; category: string; body: string; transactionRef?: string },
  ) {
    return this.support.create(partyId, body);
  }

  @Get('tickets/:ticketId')
  getOwn(@CurrentUser() partyId: string, @Param('ticketId') ticketId: string) {
    return this.support.get(ticketId, partyId);
  }

  @Post('tickets/:ticketId/messages')
  reply(@CurrentUser() partyId: string, @Param('ticketId') ticketId: string, @Body() body: { body: string }) {
    return this.support.customerReply(partyId, ticketId, body?.body);
  }

  @Post('tickets/:ticketId/close')
  @HttpCode(200)
  close(@CurrentUser() partyId: string, @Param('ticketId') ticketId: string) {
    return this.support.close(partyId, ticketId);
  }

  // --- Staff --------------------------------------------------------------

  @Get('queue')
  queue(@CurrentUser() staffId: string, @Query('status') status?: string, @Query('assigned') assigned?: string) {
    return this.support.queue(staffId, status, assigned);
  }

  @Get('queue/:ticketId')
  getAny(@Param('ticketId') ticketId: string) {
    return this.support.get(ticketId);
  }

  @Post('queue/:ticketId/assign')
  @HttpCode(200)
  assign(@CurrentUser() staffId: string, @Param('ticketId') ticketId: string) {
    return this.support.assign(staffId, ticketId);
  }

  @Post('queue/:ticketId/messages')
  staffReply(@CurrentUser() staffId: string, @Param('ticketId') ticketId: string, @Body() body: { body: string }) {
    return this.support.staffReply(staffId, ticketId, body?.body);
  }

  @Post('queue/:ticketId/resolve')
  @HttpCode(200)
  resolve(@CurrentUser() staffId: string, @Param('ticketId') ticketId: string) {
    return this.support.resolve(staffId, ticketId);
  }
}

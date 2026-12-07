import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, IdempotencyKey } from '../auth/current-user.decorator';
import { PlanningService } from './planning.service';

@Controller('planning')
export class PlanningController {
  constructor(private readonly service: PlanningService) {}

  @Get('transactions')
  transactions(@CurrentUser() partyId: string, @Query('month') month?: string) {
    return this.service.transactions(partyId, validMonth(month));
  }

  @Put('transactions/:intentId/category')
  async recategorize(@CurrentUser() partyId: string, @Param('intentId') intentId: string, @Body() body: { category?: string }) {
    await this.service.recategorize(partyId, intentId, body.category);
    return { intentId, category: body.category };
  }

  @Get('budgets')
  budgets(@CurrentUser() partyId: string, @Query('month') month?: string) {
    return this.service.budgets(partyId, validMonth(month));
  }

  @Post('budgets')
  upsertBudget(@CurrentUser() partyId: string, @Body() body: { category?: string; currency?: string; monthlyLimit?: string }) {
    return this.service.upsertBudget(partyId, body);
  }

  @Delete('budgets/:id')
  @HttpCode(204)
  async deleteBudget(@CurrentUser() partyId: string, @Param('id') id: string) {
    await this.service.deleteBudget(partyId, id);
  }

  @Get('insights')
  insights(@CurrentUser() partyId: string, @Query('months') months?: string) {
    const n = Math.min(Math.max(parseInt(months ?? '6', 10) || 6, 1), 24);
    return this.service.insights(partyId, n);
  }

  @Get('goals')
  goals(@CurrentUser() partyId: string) {
    return this.service.goals(partyId);
  }

  @Post('goals')
  createGoal(@CurrentUser() partyId: string, @Body() body: { name?: string; walletId?: string; targetAmount?: string; targetDate?: string }) {
    return this.service.createGoal(partyId, body);
  }

  @Post('goals/:id/contribute')
  @HttpCode(200)
  contribute(@CurrentUser() partyId: string, @IdempotencyKey() key: string, @Param('id') id: string, @Body() body: { amount?: string }) {
    return this.service.contribute(partyId, id, body.amount ?? '', key);
  }

  @Post('goals/:id/withdraw')
  @HttpCode(200)
  withdraw(@CurrentUser() partyId: string, @IdempotencyKey() key: string, @Param('id') id: string, @Body() body: { amount?: string }) {
    return this.service.withdraw(partyId, id, body.amount ?? '', key);
  }

  @Post('goals/:id/close')
  @HttpCode(200)
  close(@CurrentUser() partyId: string, @Param('id') id: string) {
    return this.service.close(partyId, id);
  }
}

function validMonth(month?: string): string | undefined {
  if (month === undefined) return undefined;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('month must be YYYY-MM');
  return month;
}

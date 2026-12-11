import { Body, Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { Public } from '@damp/nest-platform';
import type { Request, Response } from 'express-serve-static-core';
import { WaitlistInput, WaitlistService, toCsv } from './waitlist.service';

/**
 * The waitlist. POST /public/waitlist is reached by anonymous visitors
 * straight at this service (the gateway has no rule for it, like a payment
 * link); GET /waitlist is staff-only, behind the gateway's admin:users:manage.
 */
@Controller()
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Post('public/waitlist')
  @Public()
  @HttpCode(202)
  async join(@Req() req: Request, @Body() body: WaitlistInput) {
    await this.waitlist.join(req.ip ?? 'unknown', body);
    return { ok: true };
  }

  @Get('waitlist')
  async export(@Query('format') format: string | undefined, @Res() res: Response) {
    const rows = await this.waitlist.list();
    if (format === 'csv') {
      res.type('text/csv').attachment('waitlist.csv').send(toCsv(rows));
      return;
    }
    res.json({
      entries: rows.map((r) => ({
        name: r.name,
        phone: r.phone,
        email: r.email,
        holdsDollars: r.holds_dollars,
        source: r.source,
        createdAt: r.created_at.toISOString(),
      })),
    });
  }
}

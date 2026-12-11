import {
  BadRequestException,
  Body,
  Controller,
  createParamDecorator,
  Delete,
  ExecutionContext,
  Get,
  NotFoundException,
  Param,
  Put,
} from '@nestjs/common';
import { ServiceAuthRequest, serviceIdentityFrom } from '@damp/nest-platform';
import { KeycloakAdminClient } from '../keycloak/keycloak-admin.client';
import { PartiesRepository } from '../parties/parties.repository';
import { MeRepository, UserPreferences } from './me.repository';

/**
 * The party id bff forwarded in X-User-Id. serviceIdentityFrom only releases it
 * to a caller holding identity.user-proxy, so no other role can assert a user.
 */
const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): string =>
  serviceIdentityFrom(ctx.switchToHttp().getRequest<ServiceAuthRequest>()).userId,
);

// Mirrors CURRENCY_META in frontend/portal/src/lib/currency.ts.
const DISPLAY_CURRENCIES = ['USD', 'EUR', 'GBP', 'KES', 'BTC', 'ETH', 'SOL', 'USDT', 'USDX'];
const LOCALES = ['en-KE', 'en-US', 'en-GB', 'sw-KE'];

/** The signed-in user's own account: display preferences and sign-in security. */
@Controller('me')
export class MeController {
  constructor(
    private readonly me: MeRepository,
    private readonly parties: PartiesRepository,
    private readonly keycloak: KeycloakAdminClient,
  ) {}

  @Get('preferences')
  preferences(@CurrentUser() partyId: string): Promise<UserPreferences> {
    return this.me.getPreferences(partyId);
  }

  @Put('preferences')
  async setPreferences(
    @CurrentUser() partyId: string,
    @Body() body: Omit<UserPreferences, 'showCrypto'> & { showCrypto?: boolean },
  ): Promise<UserPreferences> {
    if (!DISPLAY_CURRENCIES.includes(body?.displayCurrency) || !LOCALES.includes(body?.locale)) {
      throw new BadRequestException(
        `displayCurrency must be one of ${DISPLAY_CURRENCIES.join(', ')} and locale one of ${LOCALES.join(', ')}`,
      );
    }
    if (body.showCrypto !== undefined && typeof body.showCrypto !== 'boolean') {
      throw new BadRequestException('showCrypto must be a boolean');
    }
    // Omitted = keep what the user chose, so a client that predates the toggle cannot reset it.
    const showCrypto = body.showCrypto ?? (await this.me.getPreferences(partyId)).showCrypto;
    const prefs = { displayCurrency: body.displayCurrency, locale: body.locale, showCrypto };
    await this.me.setPreferences(partyId, prefs);
    return prefs;
  }

  @Get('security')
  async security(@CurrentUser() partyId: string) {
    const subject = await this.subjectOf(partyId);
    const [user, credentials, sessions] = await Promise.all([
      this.keycloak.getUser(subject),
      this.keycloak.getUserCredentials(subject),
      this.keycloak.getUserSessions(subject),
    ]);
    return {
      emailVerified: user.emailVerified ?? false,
      twoFactorEnabled: credentials.some((c) => c.type === 'otp'),
      sessions: sessions.map((s) => ({
        id: s.id,
        ipAddress: s.ipAddress,
        started: new Date(s.start).toISOString(),
        lastAccess: new Date(s.lastAccess).toISOString(),
        clients: Object.values(s.clients ?? {}),
      })),
    };
  }

  @Delete('sessions/:id')
  async revokeSession(@CurrentUser() partyId: string, @Param('id') id: string) {
    // Only a session in the caller's own list may be killed; anything else is
    // indistinguishable from a session that does not exist.
    const sessions = await this.keycloak.getUserSessions(await this.subjectOf(partyId));
    if (!sessions.some((s) => s.id === id)) throw new NotFoundException('no such session');
    await this.keycloak.deleteSession(id);
    return { id, revoked: true };
  }

  private async subjectOf(partyId: string): Promise<string> {
    const party = await this.parties.findById(partyId);
    if (!party) throw new NotFoundException(`no party ${partyId}`);
    return party.keycloakSubject;
  }
}

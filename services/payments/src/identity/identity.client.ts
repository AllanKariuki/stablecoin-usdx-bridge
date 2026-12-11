import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ServiceTokenClient } from '@damp/nest-platform';

/** payments' only read from identity: which party owns an email address. */
@Injectable()
export class IdentityClient {
  private readonly baseUrl: string;

  constructor(
    config: ConfigService,
    private readonly serviceTokens: ServiceTokenClient,
  ) {
    this.baseUrl = (config.get<string>('IDENTITY_URL', { infer: true }) ?? '').replace(/\/$/, '');
  }

  /** The party id for `email`, or null when identity knows no such party (or is not configured). */
  async partyByEmail(email: string): Promise<string | null> {
    if (!this.baseUrl) return null;
    const res = await fetch(`${this.baseUrl}/internal/parties/by-email?email=${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${await this.serviceTokens.accessToken()}` },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`identity by-email returned ${res.status}`);
    return ((await res.json()) as { party_id: string }).party_id;
  }
}

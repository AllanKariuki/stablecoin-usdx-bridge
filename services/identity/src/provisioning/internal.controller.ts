import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { RequireServiceRole } from '@damp/nest-platform';
import { KeycloakAdminClient } from '../keycloak/keycloak-admin.client';
import { PartiesRepository } from '../parties/parties.repository';
import { ProvisioningService } from './provisioning.service';

/**
 * Called directly by services/auth-proxy's IdentityHTTPResolver
 * (services/auth-proxy/internal/identityclient/resolver.go) and
 * notifications' WebSocket auth — never through Traefik/the gateway, which
 * is why this returns snake_case (matching that Go client's partyLookup
 * struct tags) rather than the camelCase every other identity route would
 * use. See infra/k8s/identity-networkpolicy.yaml, which restricts ingress to
 * exactly those callers. `subject` is the Keycloak `sub` claim.
 *
 * Since H3 the callers are also authenticated in-band: both carry a
 * service-account JWT holding identity.resolve, which is what
 * @RequireServiceRole declares below.
 */
@Controller('internal/parties')
export class InternalPartiesController {
  constructor(
    private readonly provisioning: ProvisioningService,
    private readonly keycloak: KeycloakAdminClient,
    private readonly parties: PartiesRepository,
  ) {}

  @Get('by-subject/:subject')
  @RequireServiceRole('identity.resolve')
  async bySubject(@Param('subject') subject: string): Promise<{ party_id: string; org_id: string }> {
    const { partyId, orgId } = await this.provisioning.resolveBySubject(subject);
    return { party_id: partyId, org_id: orgId };
  }

  /**
   * email -> party for payment requests. Deliberately does not provision: a
   * user who has never logged in has no party, and a lookup must not create
   * one.
   */
  @Get('by-email')
  @RequireServiceRole('identity.resolve')
  async byEmail(@Query('email') email = ''): Promise<{ party_id: string }> {
    const wanted = email.trim().toLowerCase();
    const users = wanted ? await this.keycloak.findUsersByEmail(wanted) : [];
    const user = users.find((u) => u.email?.toLowerCase() === wanted);
    const party = user && (await this.parties.findBySubject(user.id));
    if (!party) throw new NotFoundException('no such party');
    return { party_id: party.id };
  }
}

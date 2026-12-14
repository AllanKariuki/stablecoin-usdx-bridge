import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditRequest, enqueueAuditEvent, Queryable } from '@damp/nest-platform';
import { randomUUID } from 'node:crypto';
import { DbService } from '../db/db.service';
import { payloadDigest } from './digest';

/**
 * Audit actions workflow emits. A maker-checker decision is the evidence an
 * auditor asks for first — who proposed, who approved, and that they were
 * different people — so each is written in the same transaction as the
 * decision itself (see enqueueAuditEvent).
 */
export const AUDIT = {
  proposed: 'workflow.request.proposed',
  approved: 'workflow.request.approved',
  rejected: 'workflow.request.rejected',
  cancelled: 'workflow.request.cancelled',
  expired: 'workflow.request.expired',
} as const;

const SERVICE = 'workflow';
const SYSTEM_ACTOR = 'system:workflow';

export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED';

export interface Policy {
  id: string;
  action: string;
  description: string;
  approvalsRequired: number;
  approverRoles: string[];
  excludeInitiator: boolean;
  expiresAfterHours: number;
}

export interface ApprovalRequest {
  id: string;
  action: string;
  policyId: string;
  subjectType: string;
  subjectId: string;
  payloadDigest: string;
  summary: Record<string, unknown>;
  requestedBy: string;
  reason: string;
  status: RequestStatus;
  callbackUrl: string;
  expiresAt: Date;
  decidedAt: Date | null;
  createdAt: Date;
  approvals: Array<{ decision: string; decidedBy: string; comment: string; createdAt: Date }>;
}

/** What the caller of a list/get may do with a request; see viewerOf. */
export interface Viewer {
  isRequester: boolean;
  canDecide: boolean;
  reason: string | null;
}

/**
 * The policy rules a decision is judged against: segregation of duties, then
 * approver roles. The one place they live — decide() enforces the result and
 * viewerOf() reports it, so the UI can never promise what decide() refuses.
 */
export function decideRefusal(
  policy: Policy,
  requestedBy: string,
  actor: { userId: string; roles: string[] },
): { audit: string; message: string } | null {
  // The single most common way maker-checker is defeated in practice: the
  // maker approves their own work because the UI let them.
  if (policy.excludeInitiator && requestedBy === actor.userId) {
    return {
      audit: 'proposer may not decide their own request',
      message: 'you proposed this request and cannot also approve it — this policy requires a second person',
    };
  }
  if (policy.approverRoles.length > 0 && !actor.roles.some((role) => policy.approverRoles.includes(role))) {
    return { audit: 'missing approver role', message: `this action requires one of: ${policy.approverRoles.join(', ')}` };
  }
  return null;
}

/** Whether `actor` can decide `request` right now, and if not, why. */
export function viewerOf(
  request: Pick<ApprovalRequest, 'requestedBy' | 'status' | 'approvals'>,
  policy: Policy | undefined,
  actor: { userId: string; roles: string[] },
): Viewer {
  const isRequester = request.requestedBy === actor.userId;
  let reason: string | null = null;
  if (request.status !== 'PENDING') reason = `this request is already ${request.status.toLowerCase()}`;
  else if (request.approvals.some((a) => a.decidedBy === actor.userId)) reason = 'you have already decided on this request';
  else if (!policy) reason = 'the policy this request was opened under no longer exists';
  else reason = decideRefusal(policy, request.requestedBy, actor)?.message ?? null;
  return { isRequester, canDecide: reason === null, reason };
}

@Injectable()
export class RequestsService {
  private readonly logger = new Logger(RequestsService.name);

  constructor(private readonly db: DbService) {}

  // --- Proposing -----------------------------------------------------------

  /**
   * Opens an approval request.
   *
   * The digest is computed here from the payload the caller sends, and the
   * caller is expected to compute the same digest over its own stored object
   * when the approval comes back. Both sides using the same canonical
   * encoding is what makes the comparison meaningful — see digest.ts.
   */
  async propose(input: {
    action: string;
    subjectType: string;
    subjectId: string;
    payload: unknown;
    summary?: Record<string, unknown>;
    requestedBy: string;
    requestedByRoles: string[];
    reason?: string;
    callbackUrl?: string;
    audit?: AuditRequest;
  }): Promise<ApprovalRequest> {
    const policy = await this.policyFor(input.action);
    if (!policy) {
      // Refused, not waved through. An action with no policy is an action
      // nobody has decided the rules for, and defaulting to "no approval
      // needed" would make forgetting to write a policy the same as deciding
      // none is required.
      throw new BadRequestException(
        `no approval policy is defined for "${input.action}"; define one before proposing against it`,
      );
    }

    const digest = payloadDigest(input.payload);
    const expiresAt = new Date(Date.now() + policy.expiresAfterHours * 3_600_000);

    const row = await this.db.transaction(async (client) => {
      const { rows } = await client.query<Record<string, any>>(
        `INSERT INTO approval_requests
           (id, action, policy_id, subject_type, subject_id, payload_digest, summary,
            requested_by, requested_by_roles, reason, callback_url, callback_status, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (subject_type, subject_id, payload_digest) DO UPDATE SET updated_at = approval_requests.updated_at
         RETURNING *, (xmax = 0) AS inserted`,
        [
        `req_${randomUUID()}`,
        input.action,
        policy.id,
        input.subjectType,
        input.subjectId,
        digest,
        JSON.stringify(input.summary ?? {}),
        input.requestedBy,
        input.requestedByRoles,
        input.reason ?? '',
        input.callbackUrl ?? '',
        input.callbackUrl ? 'PENDING' : 'NOT_REQUIRED',
        expiresAt,
      ],
      );

      // Only a request that was actually opened is audited. xmax = 0 is
      // Postgres's tell for "this row was inserted, not updated by ON
      // CONFLICT": a double-submit returns the open request and is not a
      // second proposal.
      if (rows[0].inserted) {
        await enqueueAuditEvent(
          client,
          {
            actor: input.requestedBy,
            actorRoles: input.requestedByRoles,
            action: AUDIT.proposed,
            service: SERVICE,
            subjectType: 'APPROVAL_REQUEST',
            subjectId: rows[0].id,
            afterState: { status: 'PENDING', policy: policy.id, approvalsRequired: policy.approvalsRequired },
            metadata: {
              action: input.action,
              target: { type: input.subjectType, id: input.subjectId },
              payloadDigest: digest,
              reason: input.reason ?? '',
            },
          },
          input.audit,
        );
      }
      return rows[0];
    });

    // The ON CONFLICT above makes re-proposing the *same payload for the same
    // subject* idempotent: a double-submit returns the open request rather
    // than creating a second one two approvers could each approve.
    return this.hydrate(row);
  }

  // --- Deciding ------------------------------------------------------------

  /**
   * Records one person's decision.
   *
   * Every check here is enforced against the request as it stands in the
   * database at this moment, inside one transaction holding the request's row
   * lock, because each of them is a race if it is not: two approvers deciding
   * simultaneously on a one-of-one policy, an approver deciding as a request
   * expires, the same person clicking twice. The audit event is written in
   * that same transaction, so a decision and its evidence are one fact.
   *
   * A refused decision — self-approval, a missing role — is audited too, as
   * DENIED: somebody trying to approve their own request is exactly what the
   * trail exists to show, and it is the only write such an attempt makes.
   *
   * `decidedBy` and `decidedByRoles` must be the identity the gateway
   * resolved (X-User-Id, X-Roles) — never anything the caller asserted. The
   * policy check below is only as trustworthy as where they came from, and
   * the controller is the one place that guarantees it.
   */
  async decide(input: {
    requestId: string;
    decision: 'APPROVE' | 'REJECT';
    decidedBy: string;
    decidedByRoles: string[];
    comment?: string;
    audit?: AuditRequest;
  }): Promise<ApprovalRequest> {
    const refusal = await this.db.transaction(async (client): Promise<Error | null> => {
      const { rows } = await client.query<Record<string, any>>(
        'SELECT * FROM approval_requests WHERE id = $1 FOR UPDATE',
        [input.requestId],
      );
      const request = rows[0];
      if (!request) return new NotFoundException('no such approval request');

      const { rows: policies } = await client.query<Record<string, any>>('SELECT * FROM policies WHERE id = $1', [
        request.policy_id,
      ]);
      if (!policies[0]) return new NotFoundException('the policy this request was opened under no longer exists');
      const policy = toPolicy(policies[0]);

      if (request.status !== 'PENDING') {
        return new ConflictException(`this request is already ${String(request.status).toLowerCase()}`);
      }
      if (new Date(request.expires_at).getTime() <= Date.now()) {
        // Settled and audited here, committed, and only then refused: the
        // expiry is a real state change even though this decision is not.
        await this.settleOn(client, request.id, 'EXPIRED', SYSTEM_ACTOR, 'PENDING', input.audit);
        return new ConflictException(
          'this request has expired; an approval granted against stale context is not an approval — propose it again',
        );
      }

      const deny = async (why: string, error: Error): Promise<Error> => {
        await enqueueAuditEvent(
          client,
          {
            actor: input.decidedBy,
            // The roles the refusal was judged against, so the trail shows
            // what the person held next to what the policy asked for.
            actorRoles: input.decidedByRoles,
            action: input.decision === 'APPROVE' ? AUDIT.approved : AUDIT.rejected,
            service: SERVICE,
            outcome: 'DENIED',
            subjectType: 'APPROVAL_REQUEST',
            subjectId: request.id,
            metadata: { reason: why, policy: policy.id, approverRoles: policy.approverRoles },
          },
          input.audit,
        );
        return error;
      };

      // Segregation of duties and approver roles — see decideRefusal.
      const refused = decideRefusal(policy, request.requested_by, { userId: input.decidedBy, roles: input.decidedByRoles });
      if (refused) {
        return deny(refused.audit, new ForbiddenException(refused.message));
      }

      try {
        // A savepoint, so a duplicate decision can be refused without
        // aborting the transaction the refusal is reported from.
        await client.query('SAVEPOINT decide');
        await client.query(
          `INSERT INTO approvals (id, request_id, decision, decided_by, decided_by_roles, comment)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [`apr_${randomUUID()}`, request.id, input.decision, input.decidedBy, input.decidedByRoles, input.comment ?? ''],
        );
      } catch (err) {
        // UNIQUE (request_id, decided_by). A two-of-two policy that one
        // person could satisfy by clicking twice is a one-of-one policy with
        // extra steps, so this is enforced by the database rather than by
        // the UI being careful.
        if ((err as { code?: string }).code === '23505') {
          await client.query('ROLLBACK TO SAVEPOINT decide');
          return new ConflictException('you have already decided on this request');
        }
        throw err;
      }

      // A single rejection is terminal. Requiring N rejections to match N
      // approvals would mean a request could sit half-rejected, which is not
      // a state anybody has a use for.
      let status: RequestStatus = 'PENDING';
      let approvals = 0;
      if (input.decision === 'REJECT') {
        status = 'REJECTED';
      } else {
        const { rows: counted } = await client.query<{ count: string }>(
          `SELECT count(*) FROM approvals WHERE request_id = $1 AND decision = 'APPROVE'`,
          [request.id],
        );
        approvals = Number(counted[0].count);
        if (approvals >= policy.approvalsRequired) status = 'APPROVED';
      }
      if (status !== 'PENDING') {
        await client.query(
          `UPDATE approval_requests SET status = $2, decided_at = now(), updated_at = now()
            WHERE id = $1 AND status = 'PENDING'`,
          [request.id, status],
        );
      }

      await enqueueAuditEvent(
        client,
        {
          actor: input.decidedBy,
          // Explicitly the roles the policy check above was made against —
          // the gateway's X-Roles — rather than left to default from the
          // request, so actor_roles is the authority for this decision by
          // construction, not by the two happening to agree.
          actorRoles: input.decidedByRoles,
          action: input.decision === 'APPROVE' ? AUDIT.approved : AUDIT.rejected,
          service: SERVICE,
          subjectType: 'APPROVAL_REQUEST',
          subjectId: request.id,
          beforeState: { status: 'PENDING' },
          // status stays PENDING when this approval is one of several the
          // policy needs; the trail records each approver, not just the last.
          afterState: { status, approvals, approvalsRequired: policy.approvalsRequired },
          metadata: {
            action: request.action,
            target: { type: request.subject_type, id: request.subject_id },
            payloadDigest: request.payload_digest,
            requestedBy: request.requested_by,
            comment: input.comment ?? '',
            approverRoles: policy.approverRoles,
          },
        },
        input.audit,
      );
      return null;
    });

    if (refusal) throw refusal;
    return (await this.find(input.requestId))!;
  }

  async cancel(requestId: string, by: string, audit?: AuditRequest): Promise<ApprovalRequest> {
    const request = await this.find(requestId);
    if (!request) throw new NotFoundException('no such approval request');
    // Only the proposer withdraws their own proposal. An approver who
    // disagrees rejects it, which is recorded; cancelling on their behalf
    // would erase the disagreement.
    if (request.requestedBy !== by) {
      throw new ForbiddenException('only the person who proposed a request can withdraw it');
    }
    if (request.status !== 'PENDING') {
      throw new ConflictException(`this request is already ${request.status.toLowerCase()}`);
    }
    await this.db.transaction((client) => this.settleOn(client, requestId, 'CANCELLED', by, 'PENDING', audit));
    return (await this.find(requestId))!;
  }

  /**
   * Marks lapsed requests expired.
   *
   * Run on an interval. It is not strictly required — `decide` refuses an
   * expired request anyway — but an operator's pending queue that fills with
   * requests nobody can act on is a queue nobody reads.
   */
  async expireLapsed(): Promise<number> {
    const rows = await this.db.transaction(async (client) => {
      const { rows: expired } = await client.query<{ id: string }>(
        `UPDATE approval_requests SET status = 'EXPIRED', decided_at = now(), updated_at = now()
          WHERE status = 'PENDING' AND expires_at <= now()
          RETURNING id`,
      );
      // Nobody decided these, and the trail says so: the actor is the
      // service, and the outcome is that the window closed.
      for (const { id } of expired) {
        await enqueueAuditEvent(client, {
          actor: SYSTEM_ACTOR,
          action: AUDIT.expired,
          service: SERVICE,
          subjectType: 'APPROVAL_REQUEST',
          subjectId: id,
          beforeState: { status: 'PENDING' },
          afterState: { status: 'EXPIRED' },
        });
      }
      return expired;
    });
    if (rows.length > 0) {
      this.logger.log(`expired ${rows.length} approval request(s) nobody acted on`);
    }
    return rows.length;
  }

  // --- Reading -------------------------------------------------------------

  async find(id: string): Promise<ApprovalRequest | null> {
    const { rows } = await this.db.query<Record<string, any>>('SELECT * FROM approval_requests WHERE id = $1', [id]);
    return rows[0] ? this.hydrate(rows[0]) : null;
  }

  async pending(limit = 100): Promise<ApprovalRequest[]> {
    const { rows } = await this.db.query<Record<string, any>>(
      `SELECT * FROM approval_requests WHERE status = 'PENDING' ORDER BY created_at LIMIT $1`,
      [limit],
    );
    return Promise.all(rows.map((r) => this.hydrate(r)));
  }

  async forSubject(subjectType: string, subjectId: string): Promise<ApprovalRequest[]> {
    const { rows } = await this.db.query<Record<string, any>>(
      `SELECT * FROM approval_requests WHERE subject_type = $1 AND subject_id = $2 ORDER BY created_at DESC`,
      [subjectType, subjectId],
    );
    return Promise.all(rows.map((r) => this.hydrate(r)));
  }

  /** Per-request viewer verdicts for `actor`, in the same order as `requests`. */
  async viewersFor(requests: ApprovalRequest[], actor: { userId: string; roles: string[] }): Promise<Viewer[]> {
    const policies = new Map((await this.policies()).map((p) => [p.id, p]));
    return requests.map((r) => viewerOf(r, policies.get(r.policyId), actor));
  }

  async policies(): Promise<Policy[]> {
    const { rows } = await this.db.query<Record<string, any>>('SELECT * FROM policies ORDER BY action');
    return rows.map(toPolicy);
  }

  async policyFor(action: string): Promise<Policy | null> {
    const { rows } = await this.db.query<Record<string, any>>(
      'SELECT * FROM policies WHERE action = $1 AND active',
      [action],
    );
    return rows[0] ? toPolicy(rows[0]) : null;
  }

  /** Requests whose decision still has to be delivered to the caller. */
  async undeliveredCallbacks(limit = 50): Promise<ApprovalRequest[]> {
    const { rows } = await this.db.query<Record<string, any>>(
      `SELECT * FROM approval_requests
        WHERE callback_status = 'PENDING' AND status IN ('APPROVED', 'REJECTED', 'EXPIRED')
          AND callback_url <> ''
        ORDER BY decided_at LIMIT $1`,
      [limit],
    );
    return Promise.all(rows.map((r) => this.hydrate(r)));
  }

  async markCallbackDelivered(id: string): Promise<void> {
    await this.db.query(
      `UPDATE approval_requests SET callback_status = 'DELIVERED', callback_error = '' WHERE id = $1`,
      [id],
    );
  }

  async markCallbackFailed(id: string, reason: string, dead: boolean): Promise<void> {
    await this.db.query(
      `UPDATE approval_requests
          SET callback_attempts = callback_attempts + 1,
              callback_error = $2,
              callback_status = CASE WHEN $3 THEN 'FAILED' ELSE 'PENDING' END
        WHERE id = $1`,
      [id, reason.slice(0, 2000), dead],
    );
  }

  /** Settles a pending request and audits it, on the caller's transaction. */
  private async settleOn(
    client: Queryable,
    id: string,
    status: 'EXPIRED' | 'CANCELLED',
    actor: string,
    from: RequestStatus,
    audit?: AuditRequest,
  ): Promise<void> {
    const { rows } = await client.query(
      `UPDATE approval_requests SET status = $2, decided_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'PENDING' RETURNING id`,
      [id, status],
    );
    if (rows.length === 0) return;
    await enqueueAuditEvent(
      client,
      {
        actor,
        action: status === 'EXPIRED' ? AUDIT.expired : AUDIT.cancelled,
        service: SERVICE,
        subjectType: 'APPROVAL_REQUEST',
        subjectId: id,
        beforeState: { status: from },
        afterState: { status },
      },
      audit,
    );
  }

  private async hydrate(row: Record<string, any>): Promise<ApprovalRequest> {
    const { rows: approvals } = await this.db.query<Record<string, any>>(
      'SELECT decision, decided_by, comment, created_at FROM approvals WHERE request_id = $1 ORDER BY created_at',
      [row.id],
    );
    return {
      id: row.id,
      action: row.action,
      policyId: row.policy_id,
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      payloadDigest: row.payload_digest,
      summary: row.summary ?? {},
      requestedBy: row.requested_by,
      reason: row.reason,
      status: row.status,
      callbackUrl: row.callback_url,
      expiresAt: row.expires_at,
      decidedAt: row.decided_at,
      createdAt: row.created_at,
      approvals: approvals.map((a) => ({
        decision: a.decision,
        decidedBy: a.decided_by,
        comment: a.comment,
        createdAt: a.created_at,
      })),
    };
  }
}

function toPolicy(row: Record<string, any>): Policy {
  return {
    id: row.id,
    action: row.action,
    description: row.description,
    approvalsRequired: row.approvals_required,
    approverRoles: row.approver_roles ?? [],
    excludeInitiator: row.exclude_initiator,
    expiresAfterHours: row.expires_after_hours,
  };
}

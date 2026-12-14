import { decideRefusal, Policy, viewerOf } from '../src/requests/requests.service';

const policy: Policy = {
  id: 'pol_kyc',
  action: 'kyc.approve',
  description: '',
  approvalsRequired: 1,
  approverRoles: ['compliance'],
  excludeInitiator: true,
  expiresAfterHours: 24,
};
const request = (patch: object = {}) => ({ requestedBy: 'party_1', status: 'PENDING' as const, approvals: [], ...patch });

describe('viewerOf / decideRefusal', () => {
  it('refuses the requester and flags isRequester', () => {
    const v = viewerOf(request(), policy, { userId: 'party_1', roles: ['compliance'] });
    expect(v).toMatchObject({ isRequester: true, canDecide: false });
    expect(v.reason).toMatch(/second person/);
  });

  it('refuses a role the policy does not allow', () => {
    const v = viewerOf(request(), policy, { userId: 'u2', roles: ['admin'] });
    expect(v).toEqual({ isRequester: false, canDecide: false, reason: 'this action requires one of: compliance' });
  });

  it('allows an approver role that is not the requester', () => {
    expect(viewerOf(request(), policy, { userId: 'u2', roles: ['compliance'] })).toEqual({ isRequester: false, canDecide: true, reason: null });
    expect(decideRefusal(policy, 'party_1', { userId: 'u2', roles: ['compliance'] })).toBeNull();
  });

  it('refuses a settled request or a repeat decision', () => {
    expect(viewerOf(request({ status: 'APPROVED' }), policy, { userId: 'u2', roles: ['compliance'] }).canDecide).toBe(false);
    const done = request({ approvals: [{ decision: 'APPROVE', decidedBy: 'u2', comment: '', createdAt: new Date() }] });
    expect(viewerOf(done, policy, { userId: 'u2', roles: ['compliance'] }).reason).toMatch(/already decided/);
  });
});

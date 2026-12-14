import { ReportsService } from '../src/reports/reports.service';

type Tx = { id: string; created_at: string };
const tx = (id: string, created_at: string): Tx => ({ id, created_at });

function service(getJson: jest.Mock, auditUrl = 'http://audit') {
  const config = { get: (k: string) => (k === 'AUDIT_TRAIL_URL' ? auditUrl : 'http://ledger') };
  const svc = new ReportsService({} as never, config as never, {} as never);
  (svc as any).getJson = getJson;
  return svc as any;
}

describe('transaction register paging', () => {
  it('follows next_cursor until exhausted', async () => {
    const getJson = jest
      .fn()
      .mockResolvedValueOnce({ transactions: [tx('a', '2026-01-03T00:00:00Z')], next_cursor: 'c1' })
      .mockResolvedValueOnce({ transactions: [tx('b', '2026-01-02T00:00:00Z')], next_cursor: '' });
    const r = await service(getJson).transactionRegister({});
    expect(r.rows.map((x: Tx) => x.id)).toEqual(['a', 'b']);
    expect(getJson.mock.calls[1][0]).toContain('cursor=c1');
    expect(r.summary.truncated).toBeUndefined();
  });

  it('caps at 10,000 rows and flags it', async () => {
    const page = Array.from({ length: 5000 }, (_, i) => tx(`t${i}`, '2026-01-01T00:00:00Z'));
    const getJson = jest.fn().mockResolvedValue({ transactions: page, next_cursor: 'more' });
    const r = await service(getJson).transactionRegister({});
    expect(r.rows).toHaveLength(10_000);
    expect(r.summary).toMatchObject({ truncated: true, rowCap: 10_000 });
    expect(getJson).toHaveBeenCalledTimes(2);
  });

  it('filters to [from, to+1day) and stops once a page is older than from', async () => {
    const getJson = jest
      .fn()
      .mockResolvedValueOnce({ transactions: [tx('new', '2026-01-11T00:00:00Z'), tx('in1', '2026-01-10T23:59:00Z')], next_cursor: 'c1' })
      .mockResolvedValueOnce({ transactions: [tx('in2', '2026-01-05T00:00:00Z'), tx('old', '2026-01-04T00:00:00Z')], next_cursor: 'c2' })
      .mockResolvedValueOnce({ transactions: [tx('never', '2026-01-01T00:00:00Z')], next_cursor: '' });
    const r = await service(getJson).transactionRegister({ from: '2026-01-05', to: '2026-01-10' });
    expect(r.rows.map((x: Tx) => x.id)).toEqual(['in1', 'in2']);
    expect(getJson).toHaveBeenCalledTimes(2);
  });
});

describe('audit extract', () => {
  it('asks for up to 500 and flags a full page as truncated', async () => {
    const events = Array.from({ length: 500 }, () => ({ subject_type: 'X', subject_id: '1' }));
    const getJson = jest.fn().mockResolvedValue({ events });
    const r = await service(getJson).auditExtract({ limit: 5000 });
    expect(getJson.mock.calls[0][0]).toContain('limit=500');
    expect(r.summary).toEqual({ truncated: true, rowCap: 500 });
  });
});

import pino from 'pino';
import { LOG_REDACT } from '../src/logging/logging.module';

describe('LOG_REDACT', () => {
  it('censors credentials in logged request/response headers', () => {
    const lines: string[] = [];
    const log = pino({ redact: LOG_REDACT }, { write: (l: string) => void lines.push(l) });
    log.info({
      req: { headers: { authorization: 'Bearer secret', cookie: 'sid=1', 'x-workflow-signature': 'sig', accept: 'json' } },
      res: { headers: { 'set-cookie': 'sid=2' } },
    });
    expect(lines[0]).not.toMatch(/secret|sid=|"sig"/);
    expect(JSON.parse(lines[0]).req.headers).toMatchObject({ authorization: '[REDACTED]', accept: 'json' });
  });
});

import { describe, expect, it } from 'vitest';
import { clientIp } from '@/lib/rate-limit';

function req(headers: Record<string, string>) {
  return new Request('http://localhost/api/test', { headers });
}

describe('clientIp (D-045 hardening)', () => {
  it('prefers the hosting-proxy headers over a caller-supplied x-forwarded-for', () => {
    expect(
      clientIp(
        req({
          'x-forwarded-for': '1.2.3.4, 203.0.113.9',
          'x-vercel-forwarded-for': '198.51.100.7',
          'x-real-ip': '198.51.100.8',
        }),
      ),
    ).toBe('198.51.100.7');
  });

  it('uses x-real-ip when there is no vercel header', () => {
    expect(clientIp(req({ 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '198.51.100.8' }))).toBe('198.51.100.8');
  });

  it('uses the rightmost (proxy-appended) x-forwarded-for hop, not the spoofable first entry', () => {
    expect(clientIp(req({ 'x-forwarded-for': 'spoofed, 10.0.0.5, 203.0.113.9' }))).toBe('203.0.113.9');
  });

  it('falls back to unknown', () => {
    expect(clientIp(req({}))).toBe('unknown');
  });
});

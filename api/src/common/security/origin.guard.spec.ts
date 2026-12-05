import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { OriginGuard } from './origin.guard.js';

const TUNNEL = 'https://abc-def.trycloudflare.com';
const guard = new OriginGuard({ appOrigins: ['http://127.0.0.1:8180', TUNNEL], publicUrl: TUNNEL } as never);
const call = (method: string, origin?: string, host: string | undefined = '127.0.0.1:8180') =>
  guard.canActivate({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => ({ method, headers: { origin, host } }) }) } as unknown as ExecutionContext);

describe('OriginGuard', () => {
  it('lets reads through, whatever the origin', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) expect(call(method, 'https://evil.example')).toBe(true);
  });

  it('lets a write through only from an origin of the panel', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(call(method, 'http://127.0.0.1:8180')).toBe(true);
      for (const origin of [undefined, 'null', 'https://evil.example', 'http://127.0.0.1:8181']) {
        expect(() => call(method, origin)).toThrow('Origin not allowed');
      }
    }
  });

  it('answers only requests addressed to the panel: loopback or a configured host', () => {
    for (const host of ['127.0.0.1:3340', 'localhost:8180', '[::1]:8180', 'abc-def.trycloudflare.com']) expect(call('GET', undefined, host)).toBe(true);
    // A domain pointed at 127.0.0.1 (DNS rebinding), another tunnel, and forms that only look local.
    for (const host of ['rebind.example:8180', 'other.trycloudflare.com', '127.0.0.1.evil.example', 'evil.example@127.0.0.1', '127.0.0.1/x', '', 'a b']) {
      expect(() => call('GET', undefined, host)).toThrow('Host not allowed');
    }
    expect(() => call('POST', 'http://127.0.0.1:8180', 'rebind.example')).toThrow('Host not allowed');
  });

  it('refuses a request without a Host', () => {
    expect(() => guard.canActivate({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => ({ method: 'GET', headers: {} }) }) } as unknown as ExecutionContext)).toThrow('Host not allowed');
  });
});

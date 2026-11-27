import { hostname } from 'os';
import { createRequestCheck } from './request-check';

describe('createRequestCheck', () => {
  const check = createRequestCheck(['nas.example']);
  const allowed = (headers: Record<string, string>) => check(headers) === null;

  it('accepts the page served by Spooty itself', () => {
    expect(
      allowed({ host: 'localhost:3000', origin: 'http://localhost:3000' }),
    ).toBe(true);
    expect(
      allowed({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }),
    ).toBe(true);
    expect(allowed({ host: '[::1]:3000', origin: 'http://[::1]:3000' })).toBe(
      true,
    );
  });

  it('accepts tools that send no Origin (curl, the launcher)', () => {
    expect(allowed({ host: '127.0.0.1:3000' })).toBe(true);
    expect(allowed({})).toBe(true);
  });

  it('accepts the Angular dev server, which runs on another port', () => {
    expect(
      allowed({ host: 'localhost:3000', origin: 'http://localhost:4200' }),
    ).toBe(true);
  });

  it('accepts the local network by IP address and by computer name', () => {
    expect(
      allowed({
        host: '192.168.1.20:3000',
        origin: 'http://192.168.1.20:3000',
      }),
    ).toBe(true);
    const machine = hostname()
      .toLowerCase()
      .replace(/\.local$/, '');
    expect(
      allowed({
        host: `${machine}.local:3000`,
        origin: `http://${machine}.local:3000`,
      }),
    ).toBe(true);
  });

  it('accepts the names listed in ALLOWED_HOSTS, behind a proxy too', () => {
    expect(
      allowed({ host: 'nas.example', origin: 'https://nas.example' }),
    ).toBe(true);
    expect(
      allowed({ host: '127.0.0.1:3000', origin: 'https://nas.example' }),
    ).toBe(true);
  });

  it('refuses a form posted by another site', () => {
    expect(
      check({ host: 'localhost:3000', origin: 'https://evil.example' }),
    ).toContain('autre site');
  });

  it('refuses a page served from a bare IP address that is not Spooty', () => {
    expect(
      allowed({ host: 'localhost:3000', origin: 'http://203.0.113.5' }),
    ).toBe(false);
  });

  it('refuses the "null" origin of sandboxed pages', () => {
    expect(allowed({ host: 'localhost:3000', origin: 'null' })).toBe(false);
  });

  it('refuses a domain pointed to this computer (DNS rebinding)', () => {
    // Same origin from the browser's point of view, but an unknown name
    expect(
      check({ host: 'evil.example:3000', origin: 'http://evil.example:3000' }),
    ).toContain('ALLOWED_HOSTS');
    expect(allowed({ host: 'evil.example:3000' })).toBe(false);
  });
});

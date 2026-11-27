import type { IncomingHttpHeaders } from 'http';
import { isIP } from 'net';
import { hostname } from 'os';

/** Returns why a request is refused, or null when it is allowed. */
export type RequestCheck = (headers: IncomingHttpHeaders) => string | null;

/**
 * Spooty has no password: it must only obey the page it serves itself.
 *
 * - Cross-site requests: any web page can make the browser post a form to
 *   http://localhost:3000. The browser then sends the Origin of that page, which must be
 *   Spooty's own, or a page of this computer (the Angular dev server, for instance).
 * - DNS rebinding: a web page can also point its own domain to 127.0.0.1, and then read
 *   the answers as if it were Spooty's page. The Host header then carries that domain,
 *   which must be a known name: localhost, an IP address, the name of this computer or
 *   one of `allowedHosts` (ALLOWED_HOSTS).
 */
export function createRequestCheck(allowedHosts: string[] = []): RequestCheck {
  const machine = hostname()
    .toLowerCase()
    .replace(/\.local$/, '');
  const trusted = new Set([
    machine,
    `${machine}.local`,
    ...allowedHosts.map((host) => host.trim().toLowerCase()).filter(Boolean),
  ]);
  const isTrustedName = (name: string) => isLoopback(name) || trusted.has(name);

  return (headers) => {
    const host = headers.host;
    if (host) {
      const name = parseHostname(`http://${host}`);
      if (!name || !(isIP(name) || isTrustedName(name))) {
        return `adresse « ${host} » inconnue (à ajouter dans ALLOWED_HOSTS)`;
      }
    }
    const origin = headers.origin;
    if (origin === undefined) {
      // Not sent by a browser, or a same-origin read: nothing to fear
      return null;
    }
    let url: URL;
    try {
      // "null" (sandboxed page, privacy redirect…) is not a URL: refused
      url = new URL(origin);
    } catch {
      return `origine « ${origin} » invalide`;
    }
    const sameHost = !!host && normalizeHost(url.protocol, host) === url.host;
    if (sameHost || isTrustedName(bare(url.hostname))) {
      return null;
    }
    return `demande envoyée par un autre site (${origin})`;
  };
}

function isLoopback(name: string): boolean {
  return (
    name === 'localhost' ||
    name.endsWith('.localhost') ||
    name === '::1' ||
    /^127\.\d+\.\d+\.\d+$/.test(name)
  );
}

/** "[::1]" -> "::1", lower case */
function bare(name: string): string {
  return name.replace(/^\[|\]$/g, '').toLowerCase();
}

function parseHostname(url: string): string | undefined {
  try {
    return bare(new URL(url).hostname);
  } catch {
    return undefined;
  }
}

/** "localhost:80" -> "localhost" for http, the way the browser writes the Origin */
function normalizeHost(protocol: string, host: string): string | undefined {
  try {
    return new URL(`${protocol}//${host}`).host;
  } catch {
    return undefined;
  }
}

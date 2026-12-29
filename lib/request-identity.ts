import 'server-only';
import { isIP } from 'node:net';

/**
 * Read the client address supplied by the hosting ingress. The deployment
 * must overwrite/strip client-supplied forwarding headers at the edge.
 * Invalid or absent identity is returned as null so public abuse controls fail closed.
 */
export function trustedClientIp(headers: Headers): string | null {
  const raw = headers.get('x-vercel-forwarded-for')
    || headers.get('x-real-ip')
    || headers.get('x-forwarded-for')?.split(',')[0];
  const address = raw?.split(',')[0]?.trim();
  return address && isIP(address) ? address : null;
}

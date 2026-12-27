export function safeErrorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return 'unclassified';
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && /^[a-zA-Z0-9_.:-]{1,80}$/.test(code)
    ? code
    : 'unclassified';
}

export function isMissingAuthUser(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const value = error as { status?: unknown; code?: unknown };
  return value.status === 404 || value.code === 'user_not_found';
}


/**
 * Compare service-to-service secrets without comparing the raw values or
 * returning early on the first differing digest byte.
 */
export async function matchesSecret(
  candidate: string,
  expected: string,
): Promise<boolean> {
  if (typeof candidate !== 'string' || typeof expected !== 'string' || expected.length < 32) {
    return false;
  }

  const encoder = new TextEncoder();
  const [candidateDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(candidate)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const candidateBytes = new Uint8Array(candidateDigest);
  const expectedBytes = new Uint8Array(expectedDigest);
  let difference = 0;
  for (let index = 0; index < expectedBytes.length; index += 1) {
    difference |= candidateBytes[index] ^ expectedBytes[index];
  }
  return difference === 0;
}

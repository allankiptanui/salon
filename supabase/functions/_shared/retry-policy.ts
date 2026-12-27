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

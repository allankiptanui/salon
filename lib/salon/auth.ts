// Small, pure helpers for the sign-in and sign-up forms (unit tested).

/** Platform-owner routes require an explicit second-factor sign-in path. */
export function isPlatformOwnerPath(path: string): boolean {
  return path === '/platform-owner' || path.startsWith('/platform-owner/');
}

/** Only allow redirects to paths on this site (never protocol-relative or encoded external paths). */
export function safeNext(raw: string | null | undefined, fallback = '/app'): string {
  if (!raw) return fallback;
  let candidate = raw;
  // Decode repeatedly so double-encoded slash/backslash/control characters cannot
  // become dangerous after another layer of URL decoding.
  for (let i = 0; i < 8; i++) {
    if (
      !candidate.startsWith('/') ||
      candidate.startsWith('//') ||
      candidate.includes('\\') ||
      /[\u0000-\u001f\u007f]/.test(candidate)
    ) return fallback;
    let decoded: string;
    try {
      decoded = decodeURIComponent(candidate);
    } catch {
      return fallback;
    }
    if (decoded === candidate) return raw;
    candidate = decoded;
  }
  // Excessively nested encoding is ambiguous; fail closed.
  return fallback;
}

export type FieldErrors = Partial<Record<'full_name' | 'phone' | 'email' | 'password' | 'confirm_password', string>>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Friendly checks before we call the server (the server stays the authority). */
export function validateAuth(mode: 'login' | 'signup', v: { full_name?: string; phone?: string; email: string; password: string; confirm_password?: string }): FieldErrors {
  const e: FieldErrors = {};
  if (!EMAIL.test(v.email.trim())) e.email = 'Enter a valid email address, like name@example.com.';
  if (mode === 'login') { if (!v.password) e.password = 'Enter your password.'; return e; }
  if ((v.full_name ?? '').trim().length < 2) e.full_name = 'Please enter your full name.';
  const digits = (v.phone ?? '').replace(/[\s()+-]/g, '');
  if (digits && !/^\d{9,15}$/.test(digits)) e.phone = 'Use digits only, for example 0712 345 678.';
  if (v.password.length < 8) e.password = 'Use at least 8 characters.';
  if ((v.confirm_password ?? '') !== v.password) e.confirm_password = 'Passwords do not match.';
  return e;
}

/** 0 to 4. Length and variety only: a hint for the person, not a security gate. */
export function passwordStrength(p: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  let n = 0;
  if (p.length >= 8) n++;
  if (p.length >= 12) n++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) n++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) n++;
  const score = (p.length === 0 ? 0 : Math.max(1, n)) as 0 | 1 | 2 | 3 | 4;
  return { score, label: ['', 'Weak', 'Fair', 'Good', 'Strong'][score] };
}

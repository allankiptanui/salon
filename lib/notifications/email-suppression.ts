export type EmailSuppressionDecision = 'clear' | 'suppressed' | 'unavailable';

/**
 * Checks the global hard-bounce/complaint suppression list before an email send.
 * A failed lookup is deliberately distinct from a clear result so callers can
 * fail closed and retry rather than sending without a suppression decision.
 */
export async function checkEmailSuppression(db: any, email: string): Promise<EmailSuppressionDecision> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return 'unavailable';

  try {
    const { data, error } = await db
      .from('email_suppressions')
      .select('email')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (error) return 'unavailable';
    return data ? 'suppressed' : 'clear';
  } catch {
    return 'unavailable';
  }
}

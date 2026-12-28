/**
 * Calculate a recipient's age on the appointment date using calendar dates,
 * not elapsed milliseconds (which can shift across time zones and DST).
 * Returns null for malformed dates, future birth dates or unsupported ages.
 */
export function calculateAgeOnDate(dateOfBirth: string, onDate: string): number | null {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateOnly.test(dateOfBirth) || !dateOnly.test(onDate)) return null;

  const birth = new Date(`${dateOfBirth}T00:00:00.000Z`);
  const appointment = new Date(`${onDate}T00:00:00.000Z`);
  if (Number.isNaN(birth.getTime()) || Number.isNaN(appointment.getTime())) return null;
  if (birth.toISOString().slice(0, 10) !== dateOfBirth || appointment.toISOString().slice(0, 10) !== onDate) return null;
  if (birth > appointment) return null;

  let age = appointment.getUTCFullYear() - birth.getUTCFullYear();
  const birthdayPending = appointment.getUTCMonth() < birth.getUTCMonth()
    || (appointment.getUTCMonth() === birth.getUTCMonth() && appointment.getUTCDate() < birth.getUTCDate());
  if (birthdayPending) age -= 1;

  return age >= 0 && age <= 120 ? age : null;
}

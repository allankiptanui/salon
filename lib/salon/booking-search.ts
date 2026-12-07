const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeBookingSearch(value: string): string {
  return value.replace(/[,()%*\\'"]/g, ' ').trim().slice(0, 80);
}

export function profileSearchFilter(term: string): string {
  const safe = normalizeBookingSearch(term);
  if (!safe) return '';
  const filters = [`full_name.ilike.%${safe}%`, `phone.ilike.%${safe}%`];
  const digits = safe.replace(/\\D/g, '');
  if (digits.length >= 3) {
    filters.push(`phone.ilike.%${digits}%`);
    if (digits.startsWith('0')) filters.push(`phone.ilike.%254${digits.slice(1)}%`);
  }
  return filters.join(',');
}

export function appointmentSearchFilter(term: string, customerIds: string[]): string {
  const safe = normalizeBookingSearch(term);
  if (!safe) return '';
  const filters = [`notes.ilike.%${safe}%`];
  const validIds = customerIds.filter((id) => UUID.test(id));
  if (validIds.length) filters.push(`customer_id.in.(${validIds.join(',')})`);
  return filters.join(',');
}

import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';

const querySchema = z.object({
  branch: z.string().uuid(),
  service: z.string().uuid(),
  startsAt: z.string().datetime({ offset: true })
});

function nairobiParts(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(value);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (!['receptionist', 'manager', 'admin'].includes(session.role)) return fail(403, 'forbidden', 'You cannot view walk-in availability.');
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return fail(400, 'invalid', 'Choose a branch, service and valid start time.');
  const { branch, service, startsAt } = parsed.data;
  if (!session.branchIds.includes(branch)) return fail(403, 'branch_forbidden', 'You cannot create walk-ins outside your assigned branches.');

  const start = new Date(startsAt);
  const db = admin();
  const [{ data: branchRow, error: branchError }, { data: serviceRow, error: serviceError }] = await Promise.all([
    db.from('salon_branches').select('id').eq('id', branch).eq('salon_id', session.salonId).eq('active', true).maybeSingle(),
    db.from('salon_services').select('id,duration_min').eq('id', service).eq('salon_id', session.salonId)
      .or(`branch_id.is.null,branch_id.eq.${branch}`).eq('active', true).is('deleted_at', null).maybeSingle()
  ]);
  if (branchError) return dbFail(branchError);
  if (serviceError) return dbFail(serviceError);
  if (!branchRow) return fail(404, 'branch_not_found', 'That branch is unavailable.');
  if (!serviceRow) return fail(404, 'service_not_available', 'That service is not offered at the selected branch.');

  const end = new Date(start.getTime() + serviceRow.duration_min * 60_000);
  const delayedWindowEnd = new Date(start.getTime() + serviceRow.duration_min * 60_000 + 10 * 60_000);
  const local = nairobiParts(start);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(local.weekday);
  const localDate = `${local.year}-${local.month}-${local.day}`;
  const dayStart = new Date(new Date(`${localDate}T00:00:00+03:00`).getTime()).toISOString();
  const dayEnd = new Date(new Date(`${localDate}T00:00:00+03:00`).getTime() + 86_400_000).toISOString();

  const [{ data: staffProfiles, error: staffError }, { data: memberships, error: membershipError }] = await Promise.all([
    db.from('staff_profiles').select('user_id').eq('salon_id', session.salonId).eq('branch_id', branch).eq('active', true),
    db.from('salon_memberships').select('user_id').eq('salon_id', session.salonId).eq('role', 'staff').eq('active', true)
  ]);
  if (staffError) return dbFail(staffError);
  if (membershipError) return dbFail(membershipError);
  const activeIds = new Set((memberships ?? []).map((row) => row.user_id));
  const staffIds = (staffProfiles ?? []).map((row) => row.user_id).filter((id) => activeIds.has(id));
  if (!staffIds.length) return ok([]);

  const [{ data: links, error: linkError }, { data: hours, error: hoursError }] = await Promise.all([
    db.from('staff_services').select('staff_id').eq('salon_id', session.salonId).eq('service_id', service).in('staff_id', staffIds),
    db.from('staff_hours').select('staff_id,start_time,end_time').eq('salon_id', session.salonId).eq('branch_id', branch).eq('weekday', weekday).in('staff_id', staffIds)
  ]);
  if (linkError) return dbFail(linkError);
  if (hoursError) return dbFail(hoursError);
  const qualified = [...new Set((links ?? []).map((row) => row.staff_id))];
  if (!qualified.length) return ok([]);

  const [{ data: appointments, error: appointmentError }, { data: timeOff, error: timeOffError }, { data: attendance, error: attendanceError }] = await Promise.all([
    db.from('appointments').select('id,staff_id,starts_at,ends_at').eq('salon_id', session.salonId).eq('branch_id', branch)
      .in('staff_id', qualified).in('status', ['pending', 'confirmed', 'arrived', 'waiting', 'in_service'])
      .lt('starts_at', delayedWindowEnd.toISOString()).gt('ends_at', start.toISOString()),
    db.from('staff_time_off_requests').select('staff_id,start_at,end_at').eq('salon_id', session.salonId).eq('branch_id', branch)
      .in('staff_id', qualified).eq('status', 'approved')
      .lt('start_at', delayedWindowEnd.toISOString()).gt('end_at', start.toISOString()),
    db.from('staff_time_entries').select('staff_id,clock_in_at,clock_out_at,ready_for_bookings_at').eq('salon_id', session.salonId)
      .eq('branch_id', branch).in('staff_id', qualified).gte('clock_in_at', dayStart).lt('clock_in_at', dayEnd).order('clock_in_at', { ascending: false })
  ]);
  if (appointmentError) return dbFail(appointmentError);
  if (timeOffError) return dbFail(timeOffError);
  if (attendanceError) return dbFail(attendanceError);

  const latestAttendance = new Map<string, { clock_in_at: string; clock_out_at: string | null; ready_for_bookings_at: string | null }>();
  for (const row of attendance ?? []) if (!latestAttendance.has(row.staff_id)) latestAttendance.set(row.staff_id, row);

  const available = qualified.flatMap((staffId) => {
    const shift = (hours ?? []).find((row) => row.staff_id === staffId);
    if (!shift) return [];
    const overlaps = (appointments ?? []).filter((row) =>
      row.staff_id === staffId && new Date(row.starts_at) < end && new Date(row.ends_at) > start
    );
    let candidateStart = start;
    let delayedAppointmentId: string | null = null;
    if (overlaps.length) {
      if (overlaps.length !== 1) return [];
      const busyAppointment = overlaps[0];
      const finishesAt = new Date(busyAppointment.ends_at);
      const delay = finishesAt.getTime() - start.getTime();
      if (delay <= 0 || delay > 10 * 60_000) return [];
      candidateStart = finishesAt;
      delayedAppointmentId = busyAppointment.id;
    }
    const candidateEnd = new Date(candidateStart.getTime() + serviceRow.duration_min * 60_000);
    const candidateLocal = nairobiParts(candidateStart);
    const candidateTime = `${candidateLocal.hour}:${candidateLocal.minute}:00`;
    const shiftEnd = new Date(`${localDate}T${shift.end_time}+03:00`);
    const shiftStart = shift.start_time;
    if (candidateTime < shiftStart || candidateEnd > shiftEnd) return [];
    const last = latestAttendance.get(staffId);
    if (last?.clock_out_at && candidateEnd > new Date(last.clock_out_at)) return [];
    if (last && !last.clock_out_at && !last.ready_for_bookings_at) return [];
    if ((timeOff ?? []).some((row) => row.staff_id === staffId
      && new Date(row.start_at) < candidateEnd && new Date(row.end_at) > candidateStart)) return [];
    if ((appointments ?? []).some((row) => row.staff_id === staffId && row.id !== delayedAppointmentId
      && new Date(row.starts_at) < candidateEnd && new Date(row.ends_at) > candidateStart)) return [];
    const delayMinutes = Math.round((candidateStart.getTime() - start.getTime()) / 60_000);
    return [{ id: staffId, startsAt: candidateStart.toISOString(), delayMinutes }];
  });
  return ok(available);
}

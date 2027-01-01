import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20270101150000_manager_approved_stylist_early_start_and_service_attendance_guard_v1.sql',
  'utf8'
).replace(/\s+/g, ' ').toLowerCase();
const route = readFileSync('app/api/v1/salon/workforce/route.ts', 'utf8');
const page = readFileSync('app/app/[role]/workforce/page.tsx', 'utf8');
const review = readFileSync('components/early-start-review-actions.tsx', 'utf8');
const appointmentRoute = readFileSync('app/api/v1/salon/appointments/[id]/route.ts', 'utf8');

describe('manager-approved early starts and service attendance gate', () => {
  it('restricts early-start decisions to an assigned active branch manager', () => {
    expect(migration).toContain("m.role='manager'");
    expect(migration).toContain("a.branch_id = ( select r.branch_id");
    expect(migration).toContain("if p_actor=v_request.staff_id then raise exception 'self_review_forbidden'");
    expect(route).toContain("g.s.role !== 'manager'");
    expect(page).toContain("s.role==='manager'&&x.status==='pending'");
  });

  it('requires an auditable reason and creates attendance at approval time', () => {
    expect(migration).toContain("length(trim(coalesce(p_note,''))) < 8");
    expect(migration).toContain("clock_in_at, recorded_by");
    expect(migration).toContain("v_request.staff_id, now(), p_actor");
    expect(migration).toContain("time_entry_id=v_entry");
    expect(migration).toContain("'review_note',trim(p_note)");
    expect(route).toContain("note: z.string().trim().min(8).max(500)");
    expect(review).toContain("note.trim().length < 8");
  });

  it('notifies branch managers and not receptionists about pending early starts', () => {
    expect(migration).toContain("m.role='manager'");
    expect(migration).not.toContain("m.role='receptionist'");
  });

  it('requires an open same-branch attendance record and blocks active breaks', () => {
    expect(migration).toContain("sp.branch_id=a.branch_id");
    expect(migration).toContain("p.suspended_at is null and p.deleted_at is null");
    expect(migration).toContain("e.staff_id=a.staff_id");
    expect(migration).toContain("e.branch_id=a.branch_id");
    expect(migration).toContain("e.clock_out_at is null");
    expect(migration).toContain("v_entry.break_started_at is not null");
    expect(migration).toContain("br.time_entry_id=v_entry.id and br.ended_at is null");
    expect(migration).toContain("raise exception 'stylist_not_clocked_in'");
    expect(migration).toContain("raise exception 'scheduled_start_not_reached'");
  });

  it('routes appointment transitions through the guarded salon-scoped RPC', () => {
    expect(appointmentRoute).toContain("rpc('set_appointment_status_for_salon'");
    expect(appointmentRoute).toContain('p_salon: s.salonId');
  });

  it('preserves service-role-only execution for privileged RPCs', () => {
    expect(migration).toContain("from public,anon,authenticated");
    expect(migration).toContain("to service_role");
    expect(migration).toContain("set search_path = ''");
  });
});

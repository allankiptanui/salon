import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { StaffClockControls } from '@/components/staff-clock-controls';
import { BreakWorkflowPanel } from '@/components/break-workflow-panel';
import { AttendanceCorrectionForm } from '@/components/attendance-correction-form';
import { AttendanceCorrectionRequestForm, AttendanceCorrectionReviewActions } from '@/components/attendance-correction-requests';
import { MissedClockInRequestForm, MissedClockInReviewActions } from '@/components/missed-clock-in-requests';
import { TimeOffRequestForm } from '@/components/time-off-request-form';
import { TimeOffReviewActions } from '@/components/time-off-review-actions';
import { OvertimeReviewActions } from '@/components/overtime-review-actions';
import { EarlyStartReviewActions } from '@/components/early-start-review-actions';
import { WorkforceLedgerAction } from '@/components/workforce-ledger-action';
import { CommissionAdjustmentForm } from '@/components/commission-adjustment-form';
import { CommissionAdjustmentDecision } from '@/components/commission-adjustment-decision';
import { CommissionPayoutForm } from '@/components/commission-payout-form';
import { kes } from '@/lib/salon/format';
import { fmtDateTime } from '@/lib/salon/dates';
import { calculateNetShiftMinutes } from '@/lib/salon/workforce';
import Link from 'next/link';

type Relation<T> = T | T[] | null;
type WorkforceTimeOffRequest = {
  id: string; staff_id: string; branch_id: string; start_at: string; end_at: string;
  reason: string; status: string; review_note: string | null; created_at: string;
};
type TimeOffConflictAppointment = {
  id: string; staff_id: string; branch_id: string; starts_at: string; ends_at: string; status: string;
  profiles: Relation<{ full_name: string | null }>;
  salon_services: Relation<{ name: string }>;
};
function firstRelation<T>(value: Relation<T> | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export const dynamic='force-dynamic';

export default async function Workforce({searchParams}:{searchParams:Promise<{branch?:string}>}){
  const s=await requireRole(['staff','receptionist','manager','admin']);
  const sp=await searchParams;
  const branchId=s.role==='staff'?s.branchId:(sp.branch!==undefined?(sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:''):s.role==='manager'?'':'');
  const db=admin();
  const scopeWorkforceQuery=(query:any)=>s.role==='staff'
    ? query.eq('staff_id',s.userId).in('branch_id',s.branchIds)
    : query.in('branch_id',branchId?[branchId]:s.branchIds);
  const [
    {data:branches,error:branchesError},
    {data:entries,error:entriesError},
    {data:overtime,error:overtimeError},
    {data:tips,error:tipsError},
    {data:commissions,error:commissionsError},
    {data:adjustments,error:adjustmentsError},
    {data:timeOff,error:timeOffError},
    {data:correctionRequests,error:correctionRequestsError},
    {data:missedClockIns,error:missedClockInsError}
  ] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name'),
    scopeWorkforceQuery(db.from('staff_time_entries').select('id,staff_id,branch_id,clock_in_at,clock_out_at,break_minutes,break_started_at,correction_reason,profiles!staff_time_entries_staff_id_fkey(full_name)').eq('salon_id',s.salonId).or(`clock_out_at.is.null,clock_in_at.gte.${new Date(Date.now()-31*86400000).toISOString()}`)).order('clock_in_at',{ascending:false}).limit(500),
    scopeWorkforceQuery(db.from('staff_overtime_requests').select('id,staff_id,branch_id,time_entry_id,requested_minutes,actual_minutes,reason,status,review_note,reviewed_at,created_at,overtime_started_at,overtime_ended_at,approved_at').eq('salon_id',s.salonId)).order('created_at',{ascending:false}).limit(500),
    scopeWorkforceQuery(db.from('appointment_tips').select('id,staff_id,branch_id,amount,status,method,created_at').eq('salon_id',s.salonId)).order('created_at',{ascending:false}).limit(500),
    scopeWorkforceQuery(db.from('staff_commission_ledger').select('id,staff_id,branch_id,commission_amount,status,created_at,paid_at,paid_by,payout_id,staff_commission_payouts!staff_commission_ledger_payout_id_fkey(reference,method)').eq('salon_id',s.salonId)).order('created_at',{ascending:false}).limit(500),
    scopeWorkforceQuery(db.from('staff_commission_adjustments').select('id,staff_id,branch_id,created_by,adjustment_amount,adjustment_type,reason,status,created_at,paid_at,paid_by,payout_id,staff_commission_payouts!staff_commission_adjustments_payout_id_fkey(reference,method)').eq('salon_id',s.salonId)).order('created_at',{ascending:false}).limit(500),
    scopeWorkforceQuery(db.from('staff_time_off_requests').select('id,staff_id,branch_id,start_at,end_at,reason,status,review_note,created_at').eq('salon_id',s.salonId)).order('created_at',{ascending:false}).limit(300),
    scopeWorkforceQuery(db.from('staff_attendance_correction_requests').select('id,staff_id,branch_id,time_entry_id,proposed_clock_in_at,proposed_clock_out_at,reason,status,review_note,created_at,reviewed_at').eq('salon_id',s.salonId)).order('created_at',{ascending:false}).limit(300),
    scopeWorkforceQuery(db.from('staff_missed_clock_in_requests').select('id,staff_id,branch_id,claimed_clock_in_at,claimed_clock_out_at,reason,status,review_note,created_time_entry_id,created_at,reviewed_at').eq('salon_id',s.salonId)).order('created_at',{ascending:false}).limit(300)
  ]);
  const todayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const todayStart=new Date(`${todayKey}T00:00:00+03:00`).toISOString();
  const {data:ownOpenShift,error:ownOpenShiftError}=await db.from('staff_time_entries')
    .select('id,staff_id,branch_id,clock_in_at,clock_out_at,break_minutes,break_started_at,ready_for_bookings_at')
    .eq('salon_id',s.salonId).eq('staff_id',s.userId).is('clock_out_at',null).maybeSingle();
  if(ownOpenShiftError)console.error('[workforce] own open shift lookup failed:',ownOpenShiftError.message);
  const {data:latestOwnShiftRows,error:latestOwnShiftError}=await db.from('staff_time_entries')
    .select('id,staff_id,branch_id,clock_in_at,clock_out_at,break_minutes,break_started_at,ready_for_bookings_at')
    .eq('salon_id',s.salonId).eq('staff_id',s.userId).in('branch_id',s.branchIds)
    .gte('clock_in_at',todayStart).order('clock_in_at',{ascending:false}).limit(1);
  const ownControlShift=ownOpenShift??latestOwnShiftRows?.[0]??null;
  const shiftWeekdayLabel=ownControlShift?.clock_in_at?new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Nairobi',weekday:'short'}).format(new Date(ownControlShift.clock_in_at)):null;
  const shiftWeekday=shiftWeekdayLabel?({Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6} as Record<string,number>)[shiftWeekdayLabel]:null;
  const todayWeekday = new Date(`${todayKey}T12:00:00+03:00`).getDay();
  const localNow = new Date().toLocaleTimeString('en-GB',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit',hour12:false});
  const {data:scheduledHours,error:scheduledHoursError}=s.role==='staff'&&ownControlShift&&shiftWeekday!==null
    ? await db.from('staff_hours').select('start_time,end_time').eq('salon_id',s.salonId).eq('staff_id',s.userId).eq('branch_id',ownControlShift.branch_id).eq('weekday',shiftWeekday).maybeSingle()
    : {data:null,error:null};
  const managerScheduleWeekday=ownControlShift?.clock_in_at?shiftWeekday:todayWeekday;
  const {data:managerScheduleRows,error:managerScheduleError}=['manager','receptionist'].includes(s.role)&&managerScheduleWeekday!==null
    ? await db.from('workforce_schedules').select('id,branch_id,start_time,end_time').eq('salon_id',s.salonId).eq('user_id',s.userId).eq('weekday',managerScheduleWeekday).in('branch_id',s.branchIds)
      .eq(ownControlShift?'branch_id':'salon_id',ownControlShift?ownControlShift.branch_id:s.salonId).order('start_time')
    : {data:[] as any[],error:null};
  if(latestOwnShiftError)console.error('[workforce] latest shift lookup failed:',latestOwnShiftError.message);
  if(scheduledHoursError)console.error('[workforce] scheduled finish lookup failed:',scheduledHoursError.message);
  if(managerScheduleError)console.error('[workforce] manager/receptionist schedule lookup failed:',managerScheduleError.message);
  const shiftClockTime=ownControlShift?.clock_in_at
    ? new Date(ownControlShift.clock_in_at).toLocaleTimeString('en-GB',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit',hour12:false})
    : localNow;
  const managerSchedule = (managerScheduleRows??[]).find((row:any)=>String(row.start_time).slice(0,5)<=shiftClockTime&&String(row.end_time).slice(0,5)>shiftClockTime)
    ?? (managerScheduleRows??[]).find((row:any)=>String(row.start_time).slice(0,5)>shiftClockTime)
    ?? (managerScheduleRows??[])[0]
    ?? null;
  const {data:todayScheduledHours,error:todayScheduledHoursError}=s.role==='staff'&&!ownControlShift
    ? await db.from('staff_hours').select('start_time,end_time').eq('salon_id',s.salonId).eq('staff_id',s.userId).eq('branch_id',s.branchId).eq('weekday',todayWeekday).maybeSingle()
    : {data:null,error:null};
  const shiftLocalDate=ownControlShift?.clock_in_at?new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ownControlShift.clock_in_at)):null;
  const scheduleLocalDate = shiftLocalDate ?? todayKey;
  const effectiveSchedule = s.role==='staff'?(scheduledHours??todayScheduledHours):managerSchedule;
  const scheduledStartAt=effectiveSchedule?.start_time&&scheduleLocalDate?new Date(`${scheduleLocalDate}T${effectiveSchedule.start_time}+03:00`).toISOString():null;
  const scheduledEndAt=effectiveSchedule?.end_time&&scheduleLocalDate?new Date(`${scheduleLocalDate}T${effectiveSchedule.end_time}+03:00`).toISOString():null;
  const controlBranchId=ownOpenShift?.branch_id??(s.role==='staff'?s.branchId:managerSchedule?.branch_id??s.branchId);
  const canClockIn=['staff','admin'].includes(s.role)||!!managerSchedule&&localNow>=String(managerSchedule.start_time).slice(0,5)&&localNow<String(managerSchedule.end_time).slice(0,5);
  const workforceErrors=[branchesError,entriesError,overtimeError,tipsError,commissionsError,adjustmentsError,timeOffError,correctionRequestsError,missedClockInsError,ownOpenShiftError,latestOwnShiftError,scheduledHoursError,managerScheduleError,todayScheduledHoursError].filter(Boolean);
  if(workforceErrors.length) console.error('[workforce] one or more workforce queries failed:',workforceErrors.map((error:any)=>error.message));
  const visible=(rows:any[])=> (rows??[]).filter((x:any)=>(s.role==='staff'?x.staff_id===s.userId:(!branchId||x.branch_id===branchId)&&(s.role==='admin'||s.branchIds.includes(x.branch_id))));
  const visibleTimeOff=visible(timeOff??[]) as WorkforceTimeOffRequest[];
  const timeOffStaffIds=[...new Set(visibleTimeOff.map((request)=>request.staff_id))];
  const timeOffStart=visibleTimeOff.length?visibleTimeOff.reduce((earliest,request)=>request.start_at<earliest?request.start_at:earliest,visibleTimeOff[0].start_at):null;
  const timeOffEnd=visibleTimeOff.length?visibleTimeOff.reduce((latest,request)=>request.end_at>latest?request.end_at:latest,visibleTimeOff[0].end_at):null;
  const {data:timeOffAppointmentRows,error:timeOffAppointmentsError}=!['staff','receptionist'].includes(s.role)&&timeOffStaffIds.length&&timeOffStart&&timeOffEnd
    ? await db.from('appointments').select('id,staff_id,branch_id,starts_at,ends_at,status,profiles!customer_id(full_name),salon_services!appointments_service_id_fkey(name)')
      .eq('salon_id',s.salonId).in('branch_id',s.role==='admin'?s.branchIds:(branchId?[branchId]:s.branchIds))
      .in('staff_id',timeOffStaffIds).in('status',['pending','confirmed','arrived','waiting','in_service'])
      .lt('starts_at',timeOffEnd).gt('ends_at',timeOffStart).order('starts_at').limit(500)
    : {data:[] as TimeOffConflictAppointment[],error:null};
  if(timeOffAppointmentsError)console.error('[workforce] time-off appointment conflict lookup failed:',timeOffAppointmentsError.message);
  const timeOffAppointments=(timeOffAppointmentRows??[]) as TimeOffConflictAppointment[];
  const timeOffAppointmentsFor=(request:Pick<WorkforceTimeOffRequest,'staff_id'|'start_at'|'end_at'>):TimeOffConflictAppointment[]=>timeOffAppointments.filter(appointment=>
    appointment.staff_id===request.staff_id&&appointment.starts_at<request.end_at&&appointment.ends_at>request.start_at
  );
  const visibleCorrectionRequests=visible(correctionRequests??[]);
  const visibleMissedClockIns=visible(missedClockIns??[]);
  const visibleEntries=visible(entries??[]);
  const visibleEntryIds=visibleEntries.map((x:any)=>x.id);
  const [breakRowsResult,breakReturnResult,breakCorrectionResult,breakExtensionResult]=await Promise.all([
    visibleEntryIds.length
      ? db.from('staff_time_breaks').select('id,staff_id,branch_id,time_entry_id,started_at,ended_at,planned_minutes,expected_end_at').eq('salon_id',s.salonId).in('time_entry_id',visibleEntryIds).order('started_at',{ascending:false}).limit(500)
      : Promise.resolve({data:[] as any[],error:null}),
    scopeWorkforceQuery(db.from('staff_break_return_requests') .select('id,staff_id,branch_id,break_id,requested_by,request_type,reason,reason_code,status,created_at').eq('salon_id',s.salonId)).order('created_at',{ascending:false}).limit(300),
    scopeWorkforceQuery(db.from('staff_break_correction_requests') .select('id,staff_id,branch_id,break_id,original_ended_at,proposed_ended_at,reason,status,requested_at,review_note,escalated_at,escalation_reason_code').eq('salon_id',s.salonId)).order('requested_at',{ascending:false}).limit(300),
    scopeWorkforceQuery(db.from('staff_break_extension_requests').select('id,staff_id,branch_id,time_entry_id,break_id,request_kind,request_minutes,reviewer_role,reason,emergency_impossibility_reason,status,requested_at,reviewed_by,reviewed_at,review_note').eq('salon_id',s.salonId)).order('requested_at',{ascending:false}).limit(300)
  ]);
  let visibleBreakRows=visible(breakRowsResult.data??[]);
  const visibleBreakReturnRequests=visible(breakReturnResult.data??[]);
  const visibleBreakCorrectionRequests=visible(breakCorrectionResult.data??[]);
  const visibleBreakExtensionRequests=visible(breakExtensionResult.data??[]);
  const correctionBreakIds=[...new Set(visibleBreakCorrectionRequests.map((request:any)=>request.break_id))];
  const {data:correctionBreakRows,error:correctionBreakRowsError}=correctionBreakIds.length
    ? await db.from('staff_time_breaks').select('id,staff_id,branch_id,time_entry_id,started_at,ended_at,planned_minutes,expected_end_at').eq('salon_id',s.salonId).in('id',correctionBreakIds)
    : {data:[] as any[],error:null};
  visibleBreakRows=[...new Map([...visibleBreakRows,...visible(correctionBreakRows??[])].map((item:any)=>[item.id,item])).values()];
  if(breakRowsResult.error||breakReturnResult.error||breakCorrectionResult.error||breakExtensionResult.error||correctionBreakRowsError) {
    console.error('[workforce] break workflow queries failed:',[breakRowsResult.error,breakReturnResult.error,breakCorrectionResult.error,breakExtensionResult.error,correctionBreakRowsError].filter(Boolean).map((error:any)=>error.message));
  }
  const workforceStaffIds=[...new Set([...visibleMissedClockIns,...visibleCorrectionRequests,...visibleBreakReturnRequests,...visibleBreakCorrectionRequests,...visibleBreakExtensionRequests,...visible(overtime??[]),...visible(tips??[]),...visible(commissions??[]),...visible(adjustments??[]),...visible(timeOff??[])].map((x:any)=>x.staff_id))];
  const {data:workforceProfiles,error:workforceProfilesError}=workforceStaffIds.length
    ? await db.from('profiles').select('id,full_name').in('id',workforceStaffIds)
    : {data:[] as any[],error:null};
  if(workforceProfilesError)console.error('[workforce] staff name lookup failed:',workforceProfilesError.message);
  const staffNameById=new Map((workforceProfiles??[]).map((x:any)=>[x.id,x.full_name]));
  const {data:breakRows,error:breakRowsError}=visibleEntryIds.length
    ? await db.from('staff_time_breaks').select('id,time_entry_id,started_at,ended_at,planned_minutes,overrun_minutes,overrun_flagged_at').eq('salon_id',s.salonId).in('time_entry_id',visibleEntryIds).order('started_at',{ascending:true})
    : {data:[] as any[],error:null};
  if(breakRowsError)console.error('[workforce] break history lookup failed:',breakRowsError.message);
  const {data:earlyStartRows,error:earlyStartRowsError}=scopeWorkforceQuery(
    db.from('staff_early_start_requests').select('id,staff_id,branch_id,scheduled_start_at,requested_at,status,reason,review_note,reviewed_at,early_started_at,actual_minutes,transitioned_at,time_entry_id')
      .eq('salon_id',s.salonId).gte('scheduled_start_at',new Date(Date.now()-7*86400000).toISOString())
  ).order('requested_at',{ascending:false}).limit(200);
  if(earlyStartRowsError)console.error('[workforce] early-start request lookup failed:',earlyStartRowsError.message);

  const visibleEarlyStartRequests=visible(earlyStartRows??[]);
  const ownEarlyStartRequest=s.role==='staff'?visibleEarlyStartRequests.find((request:any)=>request.scheduled_start_at.slice(0,10)===todayKey || new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'}).format(new Date(request.scheduled_start_at))===todayKey)??null:null;
  const visibleOvertime=visible(overtime??[]);
  const overtimeStaffIds=[...new Set(visibleOvertime.map((request:any)=>request.staff_id))];
  const {data:overtimeMemberships,error:overtimeMembershipError}=overtimeStaffIds.length
    ? await db.from('salon_memberships').select('user_id,role').eq('salon_id',s.salonId).in('user_id',overtimeStaffIds)
    : {data:[] as any[],error:null};
  if(overtimeMembershipError)console.error('[workforce] overtime role lookup failed:',overtimeMembershipError.message);
  const overtimeRoleById=new Map((overtimeMemberships??[]).map((membership:any)=>[membership.user_id,membership.role]));
  const {data:ownOvertimeRequest,error:ownOvertimeRequestError}=ownControlShift
    ? await db.from('staff_overtime_requests').select('id,status,created_at,overtime_started_at,overtime_ended_at,actual_minutes,requested_minutes,time_entry_id')
      .eq('salon_id',s.salonId).eq('staff_id',s.userId).eq('time_entry_id',ownControlShift.id).maybeSingle()
    : {data:null,error:null};
  if(ownOvertimeRequestError)console.error('[workforce] own overtime lookup failed:',ownOvertimeRequestError.message);
  const visibleTips=visible(tips??[]);
  const visibleCommissions=(commissions??[]).filter((x:any)=>s.role==='staff'?x.staff_id===s.userId:(!branchId||x.branch_id===branchId)&&(s.role==='admin'||s.branchIds.includes(x.branch_id)));
  const visibleAdjustments=(adjustments??[]).filter((x:any)=>s.role==='staff'?x.staff_id===s.userId:(!branchId||x.branch_id===branchId)&&(s.role==='admin'||s.branchIds.includes(x.branch_id)));
  const openHours=visibleEntries.filter((x:any)=>!x.clock_out_at);
  const todayRows=visibleEntries.filter((x:any)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x.clock_in_at))===todayKey);
  const seenPresence=new Set<string>();
  const todayPresence=todayRows.filter((x:any)=>{if(seenPresence.has(x.staff_id))return false;seenPresence.add(x.staff_id);return true;});
  const pending=visibleOvertime.filter((x:any)=>x.status==='pending'||x.status==='needs_admin_approval');
  return <>
    <PageHeader title={['staff','receptionist'].includes(s.role)?'My work records':'Workforce operations'} description="Attendance, overtime, tips and commission records. These are operational records, not payroll advice." />
    {s.role==='admin'&&<p className="mb-4 text-sm"><Link className="text-brand underline underline-offset-2" href="/app/admin/workforce-schedules">Manage manager and receptionist schedules</Link></p>}
    {!!workforceErrors.length&&<p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">Some workforce records could not be loaded. Empty sections may be incomplete; refresh or contact an administrator.</p>}
    {!['staff','receptionist'].includes(s.role)&&<form method="get" className="card mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All authorised branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply</button></form>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div className="card"><p className="label">Open shifts</p><p className="text-xl font-semibold">{openHours.length}</p></div>
      <div className="card"><p className="label">Overtime awaiting action</p><p className="text-xl font-semibold">{pending.length}</p></div>
      <div className="card"><p className="label">Tips recorded</p><p className="text-xl font-semibold">{kes(visibleTips.filter((x:any)=>x.status!=='reversed').reduce((n:number,x:any)=>n+x.amount,0))}</p></div>
      <div className="card"><p className="label">Commission ledger</p><p className="text-xl font-semibold">{kes(visibleCommissions.filter((x:any)=>x.status!=='reversed').reduce((n:number,x:any)=>n+x.commission_amount,0))}</p></div>
    </div>
    {<StaffClockControls openShiftId={ownOpenShift?.id??null} clockInAt={ownControlShift?.clock_in_at??null} breakMinutes={ownControlShift?.break_minutes??0} breakStartedAt={ownControlShift?.break_started_at??null} branchId={controlBranchId} branchLabel={branches?.find((branch:any)=>branch.id===controlBranchId)?.name??null} canClockIn={canClockIn} enableEarlyStart={s.role==='staff'} overtimeReviewerLabel={s.role==='manager'?'admin':s.role==='receptionist'?'manager':'reception'} enableOvertime={['staff','receptionist','manager'].includes(s.role)} latestShiftId={ownOpenShift?null:ownControlShift?.id??null} latestShiftClockOutAt={ownControlShift?.clock_out_at??null} scheduledStartAt={scheduledStartAt} scheduledEndAt={scheduledEndAt} earlyStartRequest={ownEarlyStartRequest?{id:ownEarlyStartRequest.id,status:ownEarlyStartRequest.status,requested_at:ownEarlyStartRequest.requested_at,early_started_at:ownEarlyStartRequest.early_started_at,scheduled_start_at:ownEarlyStartRequest.scheduled_start_at,reason:ownEarlyStartRequest.reason}:null} overtimeRequest={ownOvertimeRequest?{id:ownOvertimeRequest.id,status:ownOvertimeRequest.status,created_at:ownOvertimeRequest.created_at,overtime_started_at:ownOvertimeRequest.overtime_started_at,overtime_ended_at:ownOvertimeRequest.overtime_ended_at,actual_minutes:ownOvertimeRequest.actual_minutes,requested_minutes:ownOvertimeRequest.requested_minutes}:null}/>}

    {['staff','receptionist','manager'].includes(s.role)&&<BreakWorkflowPanel role={s.role} timeEntryId={ownOpenShift?.id??null} readyForBookingsAt={ownOpenShift?.ready_for_bookings_at??null} breaks={visibleBreakRows} returnRequests={visibleBreakReturnRequests} correctionRequests={visibleBreakCorrectionRequests} extensionRequests={visibleBreakExtensionRequests} staffNames={Object.fromEntries(staffNameById)}/>}
    {s.role==='staff'&&<MissedClockInRequestForm/>}
    <section className="mt-8"><h2 className="label mb-3">Missed clock-in reports</h2>
      {!visibleMissedClockIns.length?<p className="card text-sm text-muted">No missed clock-in reports recorded.</p>:<div className="space-y-2">{visibleMissedClockIns.map((x:any)=><article key={x.id} className="card">
        <p className="font-medium">{staffNameById.get(x.staff_id)??('Staff '+x.staff_id.slice(0,8))} · {x.status.replaceAll('_',' ')}</p>
        <p className="mt-1 text-sm">Claimed clock-in: {fmtDateTime(x.claimed_clock_in_at)}</p>
        <p className="text-sm">Claimed clock-out: {x.claimed_clock_out_at?fmtDateTime(x.claimed_clock_out_at):'Not yet clocked out'}</p>
        <p className="mt-1 text-sm text-muted">{x.reason}</p><p className="mt-1 text-xs text-muted">Submitted {fmtDateTime(x.created_at)}</p>
        {x.review_note&&<p className="mt-1 text-xs text-muted">Review note: {x.review_note}</p>}
        {x.status==='approved'&&<p className="mt-1 text-xs text-muted">Attendance entry: {x.created_time_entry_id}</p>}
        {!['staff','receptionist'].includes(s.role)&&x.status==='pending'&&<MissedClockInReviewActions requestId={x.id}/>}
      </article>)}</div>}
    </section>
    <section className="mt-8"><h2 className="label mb-3">Attendance correction requests</h2>
      {!visibleCorrectionRequests.length?<p className="card text-sm text-muted">No attendance correction requests recorded.</p>:<div className="space-y-2">{visibleCorrectionRequests.map((x:any)=><article key={x.id} className="card">
        <div className="flex flex-wrap items-start justify-between gap-3"><div>
          <p className="font-medium">{staffNameById.get(x.staff_id)??('Staff '+x.staff_id.slice(0,8))} · {x.status.replaceAll('_',' ')}</p>
          <p className="mt-1 text-sm">Proposed: {fmtDateTime(x.proposed_clock_in_at)} – {fmtDateTime(x.proposed_clock_out_at)}</p>
          <p className="mt-1 text-sm text-muted">{x.reason}</p><p className="mt-1 text-xs text-muted">Submitted {fmtDateTime(x.created_at)}</p>
          {x.review_note&&<p className="mt-1 text-xs text-muted">Review note: {x.review_note}</p>}
        </div></div>
        {!['staff','receptionist'].includes(s.role)&&x.status==='pending'&&<AttendanceCorrectionReviewActions requestId={x.id}/>}
      </article>)}</div>}
    </section>
    <section className="mt-8 space-y-3"><h2 className="label">Time-off management</h2>
      {s.role==='staff'&&<TimeOffRequestForm/>}
      {!visibleTimeOff.length?<p className="card text-sm text-muted">No time-off requests recorded.</p>:<div className="space-y-2">{visibleTimeOff.map((x:WorkforceTimeOffRequest)=><article key={x.id} className="card">
        <div className="flex flex-wrap items-start justify-between gap-3"><div>
          <p className="font-medium">{staffNameById.get(x.staff_id)??'Staff member'} · {branches?.find((branch)=>branch.id===x.branch_id)?.name??'Branch'} · {fmtDateTime(x.start_at)} – {fmtDateTime(new Date(new Date(x.end_at).getTime()-86400000).toISOString())}</p>
          <p className="mt-1 text-sm text-muted">{x.reason}</p>
          <p className="mt-1 text-xs text-muted">Submitted {fmtDateTime(x.created_at)} · {x.status.replaceAll('_',' ')}</p>
          {x.review_note&&<p className="mt-1 text-xs text-muted">Review note: {x.review_note}</p>}
          {!['staff','receptionist'].includes(s.role)&&x.status==='pending'&&(()=>{
            const conflicts=timeOffAppointmentsFor(x);
            return <div className="mt-3 rounded-xl border border-warning/30 bg-warning/5 p-3">
              <p className="text-sm font-semibold">{timeOffAppointmentsError?'Existing appointments could not be checked':conflicts.length?(`${conflicts.length} existing appointment${conflicts.length===1?'':'s'} need attention before leave approval`):'No active appointments overlap this leave request'}</p>
              {timeOffAppointmentsError&&<p className="mt-1 text-xs text-muted">Refresh this page before reviewing the request. The database will also block approval if a conflict exists.</p>}
              {!!conflicts.length&&<ul className="mt-2 space-y-2">{conflicts.map(appointment=><li key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2 text-sm">
                <span>{new Date(appointment.starts_at).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})} · {firstRelation(appointment.salon_services)?.name??'Appointment'} · {firstRelation(appointment.profiles)?.full_name??'Customer'} · {appointment.status.replaceAll('_',' ')}</span>
                <a className="text-brand underline" href={`/app/${s.role}/bookings?q=${encodeURIComponent(appointment.id)}`}>Open booking</a>
              </li>)}</ul>}
              {!!conflicts.length&&<p className="mt-2 text-xs text-muted">Contact the affected customers and use the booking’s reschedule or reassignment controls with their agreement. Do not silently change the selected stylist. Approval remains blocked until the conflicting appointments are resolved.</p>}
            </div>;
          })()}
        </div></div>
        {!['staff','receptionist'].includes(s.role)&&x.status==='pending'&&<TimeOffReviewActions id={x.id}/>}
      </article>)}</div>}
    </section>
    <section className="mt-8"><h2 className="label mb-3">Early-start authorisations</h2>{!visibleEarlyStartRequests.length?<p className="card text-sm text-muted">No early-start requests recorded.</p>:<div className="space-y-2">{visibleEarlyStartRequests.map((x:any)=><article key={x.id} className="card"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium">{staffNameById.get(x.staff_id)??'Staff member'} · {x.status.replaceAll('_',' ')}</p><p className="mt-1 text-sm text-muted">{x.reason}</p><p className="mt-1 text-xs text-muted">Requested {fmtDateTime(x.requested_at)} · Scheduled start {fmtDateTime(x.scheduled_start_at)}{x.actual_minutes!==null? ` · Early overtime ${x.actual_minutes} min`:''}</p>{x.review_note&&<p className="mt-1 text-xs text-muted">Review note: {x.review_note}</p>}</div>{s.role==='receptionist'&&x.status==='pending'&&<EarlyStartReviewActions requestId={x.id}/>}</div></article>)}</div>}</section>
    <section className="mt-8"><h2 className="label mb-3">Overtime requests</h2>{!visibleOvertime.length?<p className="card text-sm text-muted">No overtime requests recorded.</p>:<div className="space-y-2">{visibleOvertime.map((x:any)=><article key={x.id} className="card flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium">{staffNameById.get(x.staff_id)??'Staff member'} · {x.requested_minutes} minutes</p><p className="text-sm text-muted">{x.reason}</p><p className="text-xs text-muted">{new Date(x.created_at).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})} · Requested {x.requested_minutes} min · {x.overtime_ended_at?'Actual '+(x.actual_minutes??0)+' min':'Elapsed '+Math.max(0,Math.floor((Date.now()-new Date(x.overtime_started_at??x.created_at).getTime())/60000))+' min'} · {x.status.replaceAll('_',' ')}</p>{x.review_note&&<p className="mt-1 text-xs text-muted">Review / escalation note: {x.review_note}</p>}</div>{((s.role==='receptionist'&&x.status==='pending'&&overtimeRoleById.get(x.staff_id)==='staff')||(s.role==='manager'&&x.status==='pending'&&['staff','receptionist'].includes(String(overtimeRoleById.get(x.staff_id))))||(s.role==='admin'&&(x.status==='pending'||x.status==='needs_admin_approval')))&&<OvertimeReviewActions id={x.id} />}</article>)}</div>}</section>
    {!['staff','receptionist'].includes(s.role)&&s.role!=='receptionist'&&<section className="mt-8"><h2 className="label mb-3">Branch attendance — today</h2>
      {!todayPresence.length?<p className="card text-sm text-muted">No attendance punches recorded today in the selected branch scope.</p>:<div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{todayPresence.map((entry:any)=>{
        const onBreak=!entry.clock_out_at&&!!entry.break_started_at;
        const status=entry.clock_out_at?'Clocked out':onBreak?'On break':'Clocked in';
        const statusClass=entry.clock_out_at?'text-danger':onBreak?'text-warning':'text-ok';
        return <article key={entry.id} className="card flex items-start justify-between gap-3">
          <div><p className="font-medium">{entry.profiles?.full_name??'Workforce member'}</p>
            <p className="mt-1 text-xs text-muted">{branches?.find((branch)=>branch.id===entry.branch_id)?.name??'Branch'} · In {fmtDateTime(entry.clock_in_at)}</p>
            {entry.clock_out_at&&<p className="text-xs text-muted">Out {fmtDateTime(entry.clock_out_at)}</p>}
          </div><span className={`text-sm font-semibold ${statusClass}`}>{status}</span>
        </article>;
      })}</div>}
    </section>}
    <section className="mt-8"><h2 className="label mb-3">Recent time entries</h2>{!visibleEntries.length?<p className="card text-sm text-muted">No time entries recorded in the last 31 days.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Staff</th><th>Clock in</th><th>Clock out</th><th>Break detail</th><th>Net hours</th><th>{s.role==='staff'?'Request correction':'Correction'}</th></tr></thead><tbody>{visibleEntries.map((x:any)=>{const rowBreaks=(breakRows??[]).filter((b:any)=>b.time_entry_id===x.id);return <tr key={x.id} className="border-b border-line align-top last:border-0"><td className="py-2">{x.profiles?.full_name??x.staff_id.slice(0,8)}{x.correction_reason&&<p className="mt-1 text-xs text-muted">Corrected: {x.correction_reason}</p>}</td><td>{fmtDateTime(x.clock_in_at)}</td><td>{x.clock_out_at?fmtDateTime(x.clock_out_at):'Open'}</td><td><p>{x.break_minutes} min total</p>{rowBreaks.map((b:any)=><p key={b.id} className="mt-1 text-xs text-muted">{new Date(b.started_at).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'})}–{b.ended_at?new Date(b.ended_at).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'}):'In progress'} · planned {b.planned_minutes??20} min{b.overrun_minutes>0?` · ${b.overrun_minutes} min overrun flagged`:''}</p>)}{breakRowsError&&<p className="text-xs text-danger">Break details unavailable</p>}</td><td>{x.clock_out_at?(calculateNetShiftMinutes(x.clock_in_at,x.clock_out_at,rowBreaks,x.break_minutes)/60).toFixed(2):'—'}{x.clock_out_at&&rowBreaks.length>0&&Math.abs(rowBreaks.reduce((total:number,b:any)=>total+(b.ended_at?Math.max(0,(new Date(b.ended_at).getTime()-new Date(b.started_at).getTime())/60000):0),0)-x.break_minutes)>1&&<p className="mt-1 text-xs text-warning">Break total differs from legacy summary</p>}</td><td>{s.role==='staff'?(x.clock_out_at?<AttendanceCorrectionRequestForm entryId={x.id} clockInAt={x.clock_in_at} clockOutAt={x.clock_out_at}/>:<span className="text-xs text-muted">Available after clock-out</span>):<AttendanceCorrectionForm entryId={x.id} clockInAt={x.clock_in_at} clockOutAt={x.clock_out_at}/>}</td></tr>})}</tbody></table></div>}</section>
    <section className="mt-8"><h2 className="label mb-3">Tips ledger</h2>{!visibleTips.length?<p className="card text-sm text-muted">No tips recorded yet.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Stylist</th><th>Amount</th><th>Method</th><th>Status</th><th>Recorded</th><th>Action</th></tr></thead><tbody>{visibleTips.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{staffNameById.get(x.staff_id)??x.staff_id.slice(0,8)}</td><td>{kes(x.amount)}</td><td>{x.method}</td><td>{x.status.replaceAll('_',' ')}</td><td>{new Date(x.created_at).toLocaleDateString('en-KE')}</td><td>{!['staff','receptionist'].includes(s.role)&&x.status==='pending'&&<WorkforceLedgerAction id={x.id} kind="tip" action="reconcile"/>}{s.role==='admin'&&x.status==='reconciled'&&<WorkforceLedgerAction id={x.id} kind="tip" action="payout"/>}</td></tr>)}</tbody></table></div>}</section>
    <section className="mt-8"><h2 className="label mb-3">Commission ledger</h2>{!visibleCommissions.length?<p className="card text-sm text-muted">No commission entries have been generated. Commission rules must be configured and approved before accruals can be calculated.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Staff</th><th>Commission</th><th>Status</th><th>Date</th><th>Action</th></tr></thead><tbody>{visibleCommissions.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{staffNameById.get(x.staff_id)??x.staff_id.slice(0,8)}</td><td>{kes(x.commission_amount)}</td><td>{x.status}{x.payout_id&&<p className="text-xs text-muted">{x.staff_commission_payouts?.method} · {x.staff_commission_payouts?.reference}</p>}</td><td>{new Date(x.created_at).toLocaleDateString('en-KE')}</td><td>{!['staff','receptionist'].includes(s.role)&&x.status==='accrued'&&<WorkforceLedgerAction id={x.id} kind="commission" action="approve"/>}{s.role==='admin'&&x.status==='approved'&&<CommissionPayoutForm commissionId={x.id}/>}{!['staff','receptionist'].includes(s.role)&&<CommissionAdjustmentForm ledgerId={x.id} commissionAmount={x.commission_amount}/>}</td></tr>)}</tbody></table></div>}</section>
    <section className="mt-8"><h2 className="label mb-3">Commission adjustments and reversals</h2>{!visibleAdjustments.length?<p className="card text-sm text-muted">No commission adjustments have been requested.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Staff</th><th>Type</th><th>Amount</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead><tbody>{visibleAdjustments.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{staffNameById.get(x.staff_id)??x.staff_id.slice(0,8)}</td><td>{x.adjustment_type}</td><td>{kes(x.adjustment_amount)}</td><td>{x.reason}</td><td>{x.status}{x.payout_id&&<p className="text-xs text-muted">{x.staff_commission_payouts?.method} · {x.staff_commission_payouts?.reference}</p>}</td><td>{s.role==='admin'&&(x.status==='pending'||x.status==='approved')&&(x.status==='approved'||x.created_by!==s.userId)&&<CommissionAdjustmentDecision id={x.id} status={x.status}/>} {s.role==='admin'&&x.status==='pending'&&x.created_by===s.userId&&<span className="text-xs text-muted">Awaiting independent review</span>}{s.role==='manager'&&x.status==='pending'&&x.created_by!==s.userId&&<CommissionAdjustmentDecision id={x.id} status="pending"/>}</td></tr>)}</tbody></table></div>}</section>
  </>;
}

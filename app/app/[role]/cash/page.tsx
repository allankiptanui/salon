import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { CashManagement } from '@/components/cash-management';
import { getSettings } from '@/lib/settings';
import { nairobiToday } from '@/lib/salon/dates';

export const dynamic = 'force-dynamic';

export default async function CashPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const s = await requireRole(['receptionist','manager','admin']);
  const sp = await searchParams;
  const branchId = sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : s.branchId;
  const db = admin();
  const settings = await getSettings(s.salonId);
  const [{ data: branches, error: branchesError }, { data: drawer, error: drawerError }] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name'),
    db.from('cash_drawer_sessions').select('id,opening_float,opened_at,opened_by')
      .eq('salon_id',s.salonId).eq('branch_id',branchId).is('closed_at',null).maybeSingle()
  ]);
  if (branchesError || drawerError) {
    console.error('[cash-dashboard] branch/drawer query failed:',branchesError?.message,drawerError?.message);
    return <><PageHeader title="Branch cash management" /><p role="alert" className="card text-sm text-danger">Cash management data could not be loaded. Confirm that the local cash migration has been applied.</p></>;
  }
  const [{ data: entries, error: entriesError }, { data: pendingRefunds, error: refundsError }, { data: reconciliations, error: reconciliationError }, { data: shiftHistory, error: shiftHistoryError }] = await Promise.all([
    drawer ? db.from('cash_drawer_entries').select('id,entry_type,direction,amount,category,note,reference,created_at')
      .eq('salon_id',s.salonId).eq('session_id',drawer.id).order('created_at',{ascending:false}).limit(1000)
      : Promise.resolve({data:[] as any[],error:null}),
    s.role==='admin' ? db.from('cash_refund_requests')
      .select('id,payment_id,amount,reason,branch_id,created_at')
      .eq('salon_id',s.salonId).eq('status','pending').eq('branch_id',branchId).order('created_at',{ascending:true}).limit(100)
      : Promise.resolve({data:[] as any[],error:null}),
    db.from('cash_day_reconciliations').select('id,business_date,opening_float,collections,expenses,refunds,expected_closing,counted_closing,variance')
      .eq('salon_id',s.salonId).eq('branch_id',branchId).order('business_date',{ascending:false}).limit(10),
    db.from('cash_drawer_sessions').select('id,opened_at,closed_at,opening_float,expected_closing,counted_closing,variance')
      .eq('salon_id',s.salonId).eq('branch_id',branchId).order('opened_at',{ascending:false}).limit(10)
  ]);
  if (entriesError || refundsError || reconciliationError || shiftHistoryError) {
    console.error('[cash-dashboard] cash ledger query failed:',entriesError?.message,refundsError?.message,reconciliationError?.message,shiftHistoryError?.message);
    return <><PageHeader title="Branch cash management" /><p role="alert" className="card text-sm text-danger">Cash ledger data could not be loaded.</p></>;
  }
  const branch = (branches??[]).find((b:any)=>b.id===branchId);
  if (!branch) return <><PageHeader title="Branch cash management" /><p className="card text-sm text-muted">No branch is assigned to your cash operations account.</p></>;
  return <>
    <PageHeader title="Branch cash management" description={`Till operations, shift close, expenses and daily reconciliation · ${branch.name}`} />
    <CashManagement role={s.role as 'receptionist'|'manager'|'admin'} branch={branch}
      branches={branches??[]} drawer={drawer} entries={entries??[]} pendingRefunds={pendingRefunds??[]} reconciliations={reconciliations??[]} shiftHistory={shiftHistory??[]} managerRefundLimit={settings.managerRefundLimit} businessDate={nairobiToday()} />
  </>;
}

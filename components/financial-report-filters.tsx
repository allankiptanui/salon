'use client';
type Option={id:string;name:string};
export function FinancialReportFilters({branches,stylists,services,selectedBranch,defaultFrom,defaultTo}:{branches:Option[];stylists:Option[];services:Option[];selectedBranch:string;defaultFrom:string;defaultTo:string}){
  return <section className="card mt-6">
    <h2 className="font-semibold">Custom financial ledger export</h2>
    <p className="mt-1 text-sm text-muted">Filter the selected period across bookings, collections, cash movements, discounts, tips and commissions. All amounts are KES.</p>
    <form method="get" action="/api/v1/reports/financial" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-sm">From<input className="field mt-1" type="date" name="from" defaultValue={defaultFrom} required/></label>
      <label className="text-sm">To<input className="field mt-1" type="date" name="to" defaultValue={defaultTo} required/></label>
      <label className="text-sm">Branch<select className="field mt-1" name="branch" defaultValue={selectedBranch}><option value="">All authorized branches</option>{branches.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="text-sm">Stylist<select className="field mt-1" name="staff" defaultValue=""><option value="">All stylists</option>{stylists.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="text-sm">Service<select className="field mt-1" name="service" defaultValue=""><option value="">All services</option>{services.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="text-sm">Payment method<select className="field mt-1" name="provider" defaultValue=""><option value="">All methods</option><option value="cash">Cash</option><option value="mpesa">M-Pesa</option><option value="card">Card</option><option value="bank">Bank</option><option value="other">Other</option></select></label>
      <label className="text-sm">Payment status<select className="field mt-1" name="status" defaultValue=""><option value="">All statuses</option><option value="succeeded">Succeeded</option><option value="pending">Pending</option><option value="initiating">Initiating</option><option value="failed">Failed</option><option value="refunded">Refunded</option></select></label>
      <label className="text-sm">Transaction type<select className="field mt-1" name="type" defaultValue="all"><option value="all">All ledgers</option><option value="appointments">Appointments</option><option value="payments">Payments</option><option value="cash">Cash movements</option><option value="discounts">Discounts</option><option value="waivers">Deposit waivers</option><option value="tips">Tips</option><option value="commissions">Commissions</option></select></label>
      <div className="flex flex-wrap items-end gap-2"><button className="btn" name="format" value="csv">Download CSV</button><button className="btn-ghost" name="format" value="print" formTarget="_blank">Print / Save PDF</button></div>
    </form>
  </section>;
}

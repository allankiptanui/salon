import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { getSettings } from '@/lib/settings';
import { SettingsForm, BroadcastForm } from '@/components/settings-forms';
import { PageHeader } from '@/components/ui/page-header';
import { Palette, Building2, CalendarCheck, Wallet, BellRing, ShieldCheck, Clock3, HeartHandshake, Plug, UserRound, ChevronRight, Sparkles, Scale } from 'lucide-react';

export const dynamic = 'force-dynamic';
type SettingCard = { title:string; description:string; href:string; icon:React.ElementType; access?:string; group:string };

export default async function Settings() {
 const session=await requireRole(['customer','staff','receptionist','manager','admin']);
 const role=session.role; const adminUser=role==='admin'; const settings=adminUser?await getSettings(session.salonId):null;
 const cards:SettingCard[]=[
  {title:'Appearance & accessibility',description:'Personal theme, text size, contrast, motion and compact layout.',href:'/app/'+role+'/profile#accessibility',icon:Palette,group:'Personal workspace'},
  {title:'Profile & account security',description:'Contact details, password, recovery and notification preferences.',href:'/app/'+role+'/profile',icon:UserRound,group:'Personal workspace'},
  {title:'Salon profile & branches',description:'Public details, locations, opening hours and branch coverage.',href:adminUser?'/app/admin/branches':'/app/'+role+'/team',icon:Building2,access:adminUser?'Business configuration':'Role-scoped view',group:'Salon operations'},
  {title:'Booking policies',description:'Notice periods, deposits, cancellations, no-shows and waitlists.',href:'/app/'+role+'/policies',icon:CalendarCheck,group:'Salon operations'},
  {title:'Payments & cash control',description:'Collections, receipts, cash drawers, refunds and reconciliation.',href:'/app/'+role+'/cash',icon:Wallet,access:'Permission-controlled',group:'Salon operations'},
  {title:'Notifications & messaging',description:'Reminders, customer updates, templates and delivery history.',href:'/app/'+role+'/notifications',icon:BellRing,group:'Salon operations'},
  {title:'Legal & compliance',description:'Terms, privacy, consent, data retention and incident procedures.',href:'/app/'+role+'/policies',icon:Scale,group:'Governance & security'},
  {title:'Users, roles & security',description:'Role assignment, branch scope, privileged access and audit controls.',href:adminUser?'/app/admin/users':'/app/'+role+'/profile',icon:ShieldCheck,access:adminUser?'Admin / owner authority':'Personal account only',group:'Governance & security'},
  {title:'Team & workforce',description:'Schedules, attendance, breaks, overtime and commission rules.',href:'/app/'+role+'/workforce',icon:Clock3,group:'People & experience'},
  {title:'Customer experience',description:'Loyalty, reviews, feedback, family profiles and preferences.',href:role==='customer'?'/app/customer/rewards':'/app/'+role+'/customers',icon:HeartHandshake,group:'People & experience'},
  {title:'Integrations & data',description:'M-Pesa, messaging providers, calendar sync, exports and backups.',href:'#integrations',icon:Plug,access:'Privileged configuration',group:'Governance & security'}
 ];
 const visible=cards.filter(card=>{
  if(card.title==='Payments & cash control')return ['receptionist','manager','admin'].includes(role);
  if(card.title==='Salon profile & branches')return ['manager','admin'].includes(role);
  if(card.title==='Team & workforce')return role!=='customer';
  if(card.title==='Integrations & data')return adminUser;
  return true;
 });
 const groups=['Personal workspace','Salon operations','People & experience','Governance & security'];
 return <>
  <PageHeader title="Settings" description="A clear home for your personal preferences and the salon controls available to your role."/>
  <section className="mb-6 overflow-hidden rounded-2xl border border-line bg-brand text-brand-fg shadow-soft">
   <div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-6">
    <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-brand-fg/20 bg-brand-fg/10"><Sparkles size={19}/></span><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-fg/70">Your workspace</p><h2 className="mt-1 font-display text-2xl">Make Lilland feel like yours.</h2><p className="mt-1 max-w-xl text-sm text-brand-fg/75">Display choices are personal. Your theme and density never change another person’s screen.</p></div></div>
    <Link href={'/app/'+role+'/profile#accessibility'} className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-full border border-brand-fg/30 px-4 text-sm font-medium text-brand-fg transition hover:bg-brand-fg/10 sm:self-center">Personalise <ChevronRight size={16}/></Link>
   </div>
  </section>
  <div className="space-y-7">{groups.map(group=>{const entries=visible.filter(card=>card.group===group);if(!entries.length)return null;return <section key={group} aria-label={group}>
   <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">{group}</h2><span className="text-xs text-muted">{entries.length} {entries.length===1?'area':'areas'}</span></div>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{entries.map(card=>{const Icon=card.icon;return <Link key={card.title} href={card.href} className="group flex min-h-[116px] items-start gap-3 rounded-2xl border border-line bg-card p-4 transition duration-200 hover:-translate-y-0.5 hover:border-gold/70 hover:shadow-soft focus-visible:outline-2 focus-visible:outline-brand">
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-champagne text-brand"><Icon size={19} strokeWidth={1.7}/></span>
    <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">{card.title}</span><ChevronRight size={16} className="shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-brand"/></span><span className="mt-1 block text-xs leading-5 text-muted">{card.description}</span>{card.access&&<span className="mt-2 inline-block text-[10px] font-medium uppercase tracking-wide text-brand">{card.access}</span>}</span>
   </Link>})}</div>
  </section>})}</div>
  {adminUser&&settings&&<section className="mt-8 rounded-2xl border border-line bg-card p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Authorised configuration</p><h2 className="mt-1 font-display text-xl font-semibold">Business controls</h2><p className="mt-1 text-xs text-muted">Payment rule changes remain approval-controlled.</p></div><span className="badge bg-champagne text-brand">{session.authority==='owner'?'Owner authority':'Admin access'}</span></div>
   <details className="mt-4 border-t border-line pt-3"><summary className="cursor-pointer text-sm font-semibold">Salon profile and booking rules</summary><div className="mt-4"><SettingsForm s={settings} authority={session.authority==='owner'?'owner':'admin'}/></div></details>
   <details className="mt-3 border-t border-line pt-3"><summary className="cursor-pointer text-sm font-semibold">Customer announcements</summary><div className="mt-4"><BroadcastForm/></div></details>
   <details className="mt-3 border-t border-line pt-3" id="integrations"><summary className="cursor-pointer text-sm font-semibold">Integrations, data and recovery</summary><div className="mt-4 grid gap-3 md:grid-cols-3">
    <div className="rounded-xl bg-bg p-3"><p className="text-sm font-semibold">M-Pesa / Daraja</p><p className="mt-1 text-xs leading-5 text-muted">Keep credentials server-side. Verify callbacks, amount and reference, and enforce idempotency before live collections.</p></div>
    <div className="rounded-xl bg-bg p-3"><p className="text-sm font-semibold">Email, SMS and WhatsApp</p><p className="mt-1 text-xs leading-5 text-muted">Use approved providers, consent-aware sends, delivery logs, retries and suppression handling.</p></div>
    <div className="rounded-xl bg-bg p-3"><p className="text-sm font-semibold">Calendar, exports and backups</p><p className="mt-1 text-xs leading-5 text-muted">Use per-user calendar consent, permission-gated exports, scheduled backups and restore testing.</p></div>
   </div></details>
  </section>}
  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-champagne/25 p-4"><div><p className="text-sm font-semibold">Policy centre</p><p className="mt-1 text-xs text-muted">Read current salon policies or review draft versions if you have permission.</p></div><Link href={'/app/'+role+'/policies'} className="btn-ghost btn-sm">Open policy centre <ChevronRight size={15}/></Link></div>
 </>;
}

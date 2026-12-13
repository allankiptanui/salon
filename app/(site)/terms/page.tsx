import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';
import { getPublishedPublicPolicies } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Booking Terms',
  description: 'Lilland Salon booking, cancellation and payment terms.',
  alternates: { canonical: '/terms' }
};

export default async function TermsPage() {
  const policies = await getPublishedPublicPolicies(['booking','cancellations_refunds','deposits','no_show']);
  const order = ['booking','cancellations_refunds','deposits','no_show'];
  const labels: Record<string,string> = { booking:'Booking terms and conditions', cancellations_refunds:'Cancellations, rescheduling and refunds', deposits:'Deposits and payments', no_show:'Late arrival and no-show' };
  const sorted = [...policies].sort((a,b)=>order.indexOf(a.policy_key)-order.indexOf(b.policy_key));
  return (
    <div className="min-h-[65vh] bg-[#fbf7ee]">
      <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
        <Link href="/contact" className="inline-flex items-center gap-2 text-xs font-semibold text-[#07502a]"><ArrowLeft size={14}/> Contact</Link>
        <p className="mt-7 text-[10px] font-semibold uppercase tracking-[.2em] text-[#ad791b]">Before your appointment</p>
        <h1 className="mt-2 font-display text-4xl font-semibold text-[#123b26]">Booking Terms</h1>
        <p className="mt-3 text-sm leading-6 text-[#656457]">This page shows only terms that have been approved and published in the salon policy centre.</p>
        {sorted.length ? <div className="mt-8 space-y-4">{sorted.map((policy)=><article key={policy.id} className="rounded-2xl border border-[#e7decd] bg-[#fffdf8] p-5 shadow-sm sm:p-7"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl font-semibold text-[#183923]">{labels[policy.policy_key]??policy.title}</h2><span className="text-[10px] text-[#807b6d]">Version {policy.version}</span></div><p className="mt-1 text-[10px] text-[#807b6d]">Effective {new Date(policy.effective_from).toLocaleDateString('en-KE',{dateStyle:'long'})}</p><div className="mt-5 whitespace-pre-wrap break-words text-sm leading-7 text-[#55594f]">{policy.content}</div></article>)}</div> : <section className="mt-8 rounded-2xl border border-[#e7decd] bg-[#fffdf8] p-6 shadow-sm"><p className="text-[10px] font-semibold uppercase tracking-[.17em] text-[#ad791b]">Not yet published</p><h2 className="mt-2 font-display text-2xl font-semibold text-[#183923]">Booking terms are still under owner review.</h2><p className="mt-3 text-sm leading-6 text-[#656457]">The booking and cancellation policy versions currently stored for Lilland Salon are drafts. The refund matrix and operational rules need owner approval before they can be displayed as binding terms. The booking form also requires these policy versions to be published before it can accept a booking.</p><Link href="/contact" className="mt-5 inline-flex min-h-10 items-center rounded-full bg-[#07502a] px-5 text-xs font-semibold text-white">View contact and branch information</Link></section>}
      </div>
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';
import { getPublishedPublicPolicies } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Privacy Notice',
  description: 'Lilland Salon customer privacy notice and how personal information is handled.',
  alternates: { canonical: '/privacy' }
};

export default async function PrivacyPage() {
  const policies = await getPublishedPublicPolicies(['privacy_notice','marketing_consent','cookie_notice']);
  const labels: Record<string,string> = { privacy_notice:'Customer privacy notice', marketing_consent:'Optional marketing consent', cookie_notice:'Cookies and similar technologies' };
  return (
    <div className="min-h-[65vh] bg-[#fbf7ee]">
      <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
        <Link href="/contact" className="inline-flex items-center gap-2 text-xs font-semibold text-[#07502a]"><ArrowLeft size={14}/> Contact</Link>
        <p className="mt-7 text-[10px] font-semibold uppercase tracking-[.2em] text-[#ad791b]">Your information</p>
        <h1 className="mt-2 font-display text-4xl font-semibold text-[#123b26]">Privacy Notice</h1>
        <p className="mt-3 text-sm leading-6 text-[#656457]">This page displays only policy versions that have been approved and published by the salon. Draft wording is not presented as an effective policy.</p>
        {policies.length ? <div className="mt-8 space-y-4">{policies.map((policy)=><article key={policy.id} className="rounded-2xl border border-[#e7decd] bg-[#fffdf8] p-5 shadow-sm sm:p-7"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><FileText size={16} className="text-[#b88724]"/><h2 className="font-display text-xl font-semibold text-[#183923]">{labels[policy.policy_key]??policy.title}</h2></div><span className="text-[10px] text-[#807b6d]">Version {policy.version}</span></div><p className="mt-1 text-[10px] text-[#807b6d]">Effective {new Date(policy.effective_from).toLocaleDateString('en-KE',{dateStyle:'long'})}</p><div className="mt-5 whitespace-pre-wrap break-words text-sm leading-7 text-[#55594f]">{policy.content}</div></article>)}</div> : <section className="mt-8 rounded-2xl border border-[#e7decd] bg-[#fffdf8] p-6 shadow-sm"><p className="text-[10px] font-semibold uppercase tracking-[.17em] text-[#ad791b]">Not yet published</p><h2 className="mt-2 font-display text-2xl font-semibold text-[#183923]">The privacy notice is still under owner review.</h2><p className="mt-3 text-sm leading-6 text-[#656457]">The salon's current privacy policy record is a draft. The controller's legal identity and privacy contact details must be confirmed before a complete customer-facing notice can be published. We will not display a draft or invent those details here.</p><Link href="/contact" className="mt-5 inline-flex min-h-10 items-center rounded-full bg-[#07502a] px-5 text-xs font-semibold text-white">View contact and branch information</Link></section>}
        <p className="mt-6 text-xs leading-5 text-[#807b6d]">For a published policy, the version and effective date shown above identify the text currently made available by the salon.</p>
      </div>
    </div>
  );
}

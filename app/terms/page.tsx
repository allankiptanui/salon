import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Terms of Service | Lilland' };

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="eyebrow">Lilland · Independent professionals</p>
      <h1 className="mt-3 text-3xl font-semibold">Terms of Service</h1>
      <p className="mt-2 text-sm text-muted">Version 2026-12-19-draft-1 · Draft for owner and Kenyan legal review</p>
      <div className="mt-8 rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm leading-6">
        This is the working terms document presented by the onboarding implementation. It is not approved legal advice and must be reviewed and approved before public launch.
      </div>
      <article className="prose prose-sm mt-8 max-w-none">
        <h2>1. About Lilland</h2>
        <p>Lilland provides software and marketplace tools that help customers discover beauty services and communicate with independent beauty professionals and participating salons. Features may include professional profiles, service listings, availability, appointment management, payments, reviews and notifications.</p>
        <h2>2. Independent professional accounts</h2>
        <p>When you register as an independent professional, you are applying to use Lilland in your own professional capacity. You are responsible for the accuracy of your legal identity, contact information, qualifications, service descriptions, prices, availability and locations. Registration does not itself approve or publish a professional profile.</p>
        <h2>3. Independent business relationship</h2>
        <p>Unless a separate written agreement says otherwise, independent professionals operate their own businesses and are not employees, agents or partners of Lilland. You are responsible for the services you provide, applicable licences and permits, professional conduct, taxes, insurance and compliance with applicable law. Lilland does not employ or supervise independent professionals merely because they use the marketplace.</p>
        <h2>4. Verification and publication</h2>
        <p>Lilland may request information reasonably needed to verify an account or professional listing. You must provide truthful information and must not impersonate another person, submit another person's documents without authority, or publish misleading claims. Profiles and services may remain hidden while review is pending and may be restricted, returned for changes or removed where permitted by the applicable policies.</p>
        <h2>5. Services, appointments and customer safety</h2>
        <p>You must accurately describe each service, duration, price, delivery method and any travel or location conditions. You must keep availability current, honour accepted appointments or promptly use the supported cancellation process, communicate material changes, and protect customer information. Do not request or use a customer's private destination information for an unrelated purpose.</p>
        <h2>6. Payments, fees and subscriptions</h2>
        <p>Payment methods, deposits, refunds, provider settlements, subscriptions and any marketplace fees are governed by the applicable in-product terms and disclosures presented before the relevant transaction. Do not treat an appointment as paid or settled until the platform records the relevant payment status. Lilland may update its commercial plans with notice as required by applicable law.</p>
        <h2>7. Acceptable use</h2>
        <p>You must not use Lilland for unlawful, deceptive, discriminatory, abusive or unsafe conduct; manipulate reviews or bookings; bypass platform security; misuse customer or provider data; or upload content that infringes another person's rights. You must keep your credentials confidential and promptly report suspected account compromise.</p>
        <h2>8. Reviews and content</h2>
        <p>You retain responsibility for content you submit and must have the rights and permissions needed to use it. Lilland may moderate content and reviews under its platform rules. Do not post personal, confidential or identifying information about customers without a lawful basis and appropriate permission.</p>
        <h2>9. Suspension and termination</h2>
        <p>Lilland may limit, suspend or close access where reasonably necessary for security, legal compliance, suspected fraud, serious customer-safety concerns, policy breaches or non-payment, subject to applicable law and any required notice or review process.</p>
        <h2>10. Availability and liability</h2>
        <p>The platform is provided subject to maintenance, outages and changes. To the extent permitted by law, Lilland is not responsible for the independent professional's performance of a service or for disputes arising directly between a customer and an independent professional. Nothing in these terms excludes liability that cannot lawfully be excluded.</p>
        <h2>11. Changes and governing law</h2>
        <p>We may revise these terms and will record the version accepted during professional registration. Material changes will be communicated as required by law. These terms are intended to operate under the laws of Kenya, subject to any mandatory consumer or other protections that apply.</p>
        <h2>12. Questions</h2>
        <p>Use the support channel provided within Lilland to raise a question or concern about these terms.</p>
      </article>
    </main>
  );
}

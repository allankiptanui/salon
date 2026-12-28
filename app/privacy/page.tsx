import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy Policy | Lilland' };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="eyebrow">Lilland · Independent professionals</p>
      <h1 className="mt-3 text-3xl font-semibold">Privacy Policy</h1>
      <p className="mt-2 text-sm text-muted">Version 2026-12-19-draft-1 · Draft for owner and Kenyan legal review</p>
      <div className="mt-8 rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm leading-6">
        This is the working privacy notice presented by the onboarding implementation. The final data-controller details, retention periods, contact details and cross-border processing disclosures must be confirmed before public launch.
      </div>
      <article className="prose prose-sm mt-8 max-w-none">
        <h2>1. Scope</h2>
        <p>This notice describes the information Lilland may process when an independent beauty professional creates an account and uses professional marketplace features. Separate notices or in-product disclosures may apply to customers, salon staff and particular payment or verification services.</p>
        <h2>2. Information collected</h2>
        <p>Professional registration collects your legal first and last names, mobile number, email address and account credentials. We record the versions of the Terms of Service and this notice that you accept, the acceptance time and a one-way hash of the connection IP address where available. Passwords are handled by the authentication provider and are not stored in the professional consent record.</p>
        <p>As you continue onboarding, Lilland may process your public professional name, biography, experience, specialties, languages, service catalogue, prices, availability, service locations, portfolio content and information submitted for verification. Booking and payment features may also process appointment, transaction, refund and settlement records.</p>
        <h2>3. How information is used</h2>
        <p>Information may be used to create and secure your account; record legal acknowledgements; verify professional eligibility; review and publish profiles; operate bookings, notifications and payments; prevent fraud and abuse; provide support; maintain audit records; and meet legal obligations.</p>
        <h2>4. Public and private information</h2>
        <p>Information selected for your public professional profile, service listing or public studio location may be shown to marketplace visitors. Legal identity details, private verification documents, private mobile base addresses, customer destination details, credentials and internal moderation records are not intended for public display. Access to private information is restricted according to role, purpose and platform controls.</p>
        <h2>5. Sharing</h2>
        <p>Information may be shared with the customer or professional involved in a booking to the extent needed to arrange and provide the service, with service providers that support hosting, authentication, communications, payment processing or verification, and with authorities where required by law. A provider's privacy practices may also apply when you use its service.</p>
        <h2>6. Security and retention</h2>
        <p>Lilland uses technical and organisational safeguards intended to protect information, including access controls and restricted storage for sensitive records. No system can be guaranteed completely secure. Records may be retained for as long as needed for account operation, legal acceptance evidence, financial reconciliation, dispute handling, security and legal compliance, then deleted or de-identified where appropriate.</p>
        <h2>7. Your choices and rights</h2>
        <p>Depending on applicable law, you may have rights to request access, correction, deletion, restriction or a copy of personal information, and to object to certain processing. Some records may need to be retained for legal, security or financial reasons. You can use Lilland's support channel to make a privacy request.</p>
        <h2>8. Location and cross-border processing</h2>
        <p>Some service providers may process information in countries other than Kenya. The final production notice will identify relevant recipients, safeguards and contact details once the deployed service configuration is confirmed. Precise customer destinations and private provider locations must only be disclosed through the authorised booking workflow.</p>
        <h2>9. Children</h2>
        <p>Independent professional registration is intended for adults who are legally able to provide the listed services. Do not submit a child's personal information unless a supported feature and lawful basis expressly permit it.</p>
        <h2>10. Updates and contact</h2>
        <p>We may update this notice and will record the version acknowledged during registration. Material changes will be communicated as required by law. Use the support channel provided within Lilland to submit a privacy question or request.</p>
      </article>
    </main>
  );
}

-- Lilland Salon policy drafts v1. Replays the exact source-controlled drafts into the policy centre.
-- This is a data migration; all records remain drafts until separately reviewed and published.
begin;
do $seed$
begin
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'booking','Booking Terms and Conditions','LILLAND SALON — BOOKING TERMS AND CONDITIONS
Draft for owner and Kenyan legal review. Not effective until approved and published.

1. Booking and confirmation. Customers may request an appointment online, by telephone, WhatsApp or at reception. An online request is not confirmed until Lilland Salon issues a booking confirmation. Availability, service duration, stylist and price are checked again when the booking is submitted. The salon may contact the customer if a requested service, stylist or slot is unavailable.

2. Customer information. The person making the booking must provide accurate contact details and the name of the person receiving the service. Where a service is for a child or another dependent, the booking adult must provide accurate age information and remain responsible for the booking and the dependent''s welfare.

3. Account after guest booking. A guest may begin a booking without an account. To complete the guest booking journey, the customer must create an account after the booking request and verify the email address used for the booking. The booking claim link is personal, single-use and expires after 48 hours. Do not share it. If it expires, contact reception.

4. Price and service. The price displayed is based on the selected service, applicable branch and configured price category. Any extras, changes or additional work must be explained and agreed before they are provided. The salon must not charge for unapproved extras.

5. Deposits and payment. The current system setting is a 30% deposit and a 10-minute payment window after account claim; these settings are provisional and must be confirmed by the owner before publication. The guest verification hold is currently 48 hours. A booking is not treated as paid until the payment provider confirms the transaction and the salon records it. Never send an M-Pesa PIN or password to salon staff.

6. Arrival. Please arrive on time. Late arrival may shorten the service or require rescheduling if the stylist cannot complete the service without affecting later customers. Any late-arrival charge must be disclosed and approved before publication.

7. Changes and cancellation. The current salon setting allows cancellation up to 2 hours before the appointment. The detailed cancellation, refund and no-show rules are separate policies and must be read before booking. This configured value must be verified by the owner.

8. Health, allergies and suitability. Tell the salon before the appointment about allergies, sensitivities, scalp or skin concerns, recent treatments and any relevant product reactions. The salon may decline or adapt a service where it reasonably considers the service unsafe or unsuitable, explaining the reason and any payment consequences.

9. Conduct and safety. Customers and staff must treat each other respectfully. Harassment, threats, discrimination, violence, intoxication that creates a safety risk, or damage to property may result in the service being stopped and the person being asked to leave. Any refund decision follows the published refund policy and applicable law.

10. Complaints. Raise concerns promptly with the stylist or receptionist, or contact the salon using the verified contact details shown on the booking confirmation. The salon will review complaints fairly and will not retaliate against a customer for raising a concern.

11. Privacy. Personal information is handled under the salon privacy notice. Booking consent is required for the booking and cancellation terms. Marketing consent is optional and separate.

12. Changes to terms. Material changes will be versioned and made available before they take effect. Customers may be asked to accept the new version for future bookings. A new policy version does not silently rewrite an already confirmed booking.

13. Governing framework. These terms are intended to operate under the laws of Kenya, including applicable consumer-protection and data-protection requirements. Mandatory legal rights are not excluded.

Before publication, the owner must verify the salon''s legal business identity, public contact details, actual payment/deposit settings, late-arrival rules, service-specific safety instructions and dispute contact.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'deposits','Deposits and Payment Priority Policy','LILLAND SALON — DEPOSITS AND PAYMENT PRIORITY
Draft for owner, finance and Kenyan legal review. Not effective until approved and published.

1. Purpose. Deposits help reserve appointment time and reduce avoidable no-shows. The salon must explain the deposit amount, payment deadline, payment method and refund treatment before the customer commits.

2. Current configuration. The system currently stores a 30% deposit setting and a 10-minute payment hold after a guest claims the booking. The guest verification hold is currently 48 hours. These are configuration observations, not final policy promises. The owner must confirm or change them before publication.

3. Calculation. Unless a service-specific rule is displayed, the deposit is calculated from the confirmed service price before any separately agreed extras. The checkout must show the exact KSh amount and balance due. Rounding must be consistent and visible.

4. Payment methods. M-Pesa or another approved payment method may be offered. The salon will rely on the provider''s verified payment confirmation, not a customer screenshot alone. Staff must never request a PIN, password or one-time authentication code.

5. Payment priority. A booking is only secured according to the status shown in the booking confirmation. A pending payment does not constitute a successful payment. Where payment is not received within the displayed window, the system may release the appointment slot after checking that no payment is in progress.

6. Deposits and cancellations. Whether a deposit is refundable, transferable or retained depends on the published cancellation and refund policy and applicable law. Staff must not invent exceptions or promise a refund outside their authority.

7. Waivers. Only authorised staff may waive a deposit, within system permissions and recorded reason codes. A waiver must be auditable and must not be used to discriminate between customers.

8. Reconciliation. Every collection must be linked to the booking, amount, provider reference, branch and receipt. Refunds and reversals must be recorded separately. Cash collections must be reconciled by the responsible cashier.

9. Errors and disputes. If a payment is deducted but not reflected, the customer should provide the transaction reference through the verified salon contact channel. Staff should check provider records before requesting another payment.

10. Review. The owner should review deposit percentages, payment windows, provider fees, refunds, chargebacks and exceptions periodically.

Before publication, confirm the 30% rate, the payment timer, the 48-hour guest claim period, accepted payment methods, treatment of failed or delayed payments, and the exact refund rules.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'cancellations_refunds','Cancellations, Rescheduling and Refunds','LILLAND SALON — CANCELLATIONS, RESCHEDULING AND REFUNDS
Draft for owner and Kenyan legal review. Not effective until approved and published.

1. Customer cancellation window. The current salon configuration is 2 hours before the appointment. The owner must confirm this value before publication. Customers should cancel through their account or contact reception using the verified salon contact details.

2. Rescheduling. Requests to move an appointment are subject to actual stylist, service and branch availability. A reschedule is not complete until the new date and time are confirmed. The salon will show any price or deposit difference before accepting the change.

3. Cancellation by the salon. If Lilland Salon cancels or cannot provide the confirmed service, the customer may choose an available replacement appointment or a refund of amounts paid for the undelivered service, subject to applicable law. The salon should communicate promptly and record the reason.

4. Customer cancellation. Refund eligibility depends on the notice given, whether the salon has already incurred an agreed non-refundable cost, and applicable consumer law. The final published policy must state clearly whether deposits are refundable at each notice interval. Do not assume a deposit is automatically forfeited.

5. Late arrival and missed appointments. If a customer arrives late, the salon will make reasonable efforts to provide the service where time permits. If the service cannot be completed, reception will explain available rescheduling or refund options under the approved policy. No-show treatment is covered in the separate no-show policy.

6. Refund processing. Approved refunds should be returned through the original payment method where practicable, with a reference and an expected processing period communicated to the customer. Provider and bank processing times may vary. Cash refunds require authorisation and a signed or electronic record.

7. Refund authority. Staff may not promise or issue refunds beyond their role-based limits. Requests above the manager''s configured limit must follow the owner approval workflow. The currently configured manager limit is KSh 300; the owner must verify this before publication.

8. Evidence and records. The salon records cancellation time, appointment status, payment references, refund decision, authoriser, reason and communication history.

9. Complaints. A customer who disagrees with a cancellation or refund decision may request a review by the manager or owner. The salon will consider the booking record and applicable law.

10. Legal rights. Nothing in this policy removes rights that cannot lawfully be excluded under Kenyan law.

Before publication, the owner must set a clear refund matrix for early cancellation, late cancellation, salon cancellation, rescheduling, partial service and provider payment failure. Confirm the two-hour window and KSh 300 approval limit.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'no_show','Late Arrival and No-Show Policy','LILLAND SALON — LATE ARRIVAL AND NO-SHOW
Draft for owner review. Not effective until approved and published.

1. Punctuality. Customers should arrive at the time stated in the confirmation. The salon recommends arriving a few minutes early where consultation or preparation is needed.

2. Late arrival. If a customer is late, the salon will assess the remaining time, the service required and the next appointments. The salon may provide the service in the remaining time, offer a shorter agreed service, or propose a new appointment. No extra charge or reduced service may be imposed without clear explanation and agreement.

3. Grace period. The salon has not yet approved a fixed grace period. The owner must set one before publication. Until then, staff should use reasonable judgement and record the decision.

4. No-show. A no-show occurs when a customer does not attend and has not cancelled or contacted the salon within the approved notice window. Staff must make a reasonable attempt to contact the customer where appropriate and record the outcome.

5. Deposit treatment. Any deposit retention or future booking restriction must follow the published cancellation and refund policy, be communicated before booking and comply with applicable law. No automatic forfeiture should be assumed until the owner approves the rule.

6. Repeated no-shows. The salon may request prepayment or a deposit for future appointments only under a consistent, disclosed and authorised rule. Decisions must be non-discriminatory and documented.

7. Salon delay. If the salon or stylist is running late, staff should inform the customer and offer a reasonable choice, including waiting, rescheduling or an appropriate refund where service is not delivered.

8. Children and dependants. The accompanying adult remains responsible for timely arrival and supervision.

9. Records. Record arrival time, contact attempts, reason where voluntarily provided, outcome and any payment decision.

Before publication, approve a grace period, contact attempt procedure, deposit consequences and any repeated-no-show restriction.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'privacy_notice','Customer Privacy Notice','LILLAND SALON — CUSTOMER PRIVACY NOTICE
Draft for Kenyan Data Protection Act review. Not effective until the data controller identity and contacts are verified.

1. Who is responsible. The data controller is the legal person or business operating Lilland Salon. Its full registered name, registration details and privacy contact must be inserted here before publication: [LEGAL BUSINESS NAME], [REGISTRATION DETAILS], [PRIVACY CONTACT EMAIL], [POSTAL / PHYSICAL ADDRESS].

2. Information collected. Depending on the interaction, the salon may collect name, email, telephone number, booking and service history, branch and stylist choices, payment status and references, account identifiers, customer preferences, communications, complaints, and consent records. The salon should not collect information that is unnecessary for the stated purpose.

3. Sensitive information. Customers may voluntarily tell the salon about allergies, skin or scalp sensitivities, product reactions or accessibility needs. Such information should be limited to what is necessary to provide a safe service, access-controlled and not used for unrelated purposes.

4. Purposes. Information may be used to create and manage appointments, verify guest bookings, provide services, process payments and refunds, send service-related confirmations and reminders, respond to requests and complaints, maintain accounts, protect systems, prevent fraud, meet legal obligations and keep required business records.

5. Legal basis. The salon will identify and document the appropriate lawful basis for each purpose under Kenya''s Data Protection Act, 2019 and applicable regulations. Contract-related processing, legal obligations and legitimate interests must be assessed appropriately. Consent is used where required and must be freely given, specific, informed and withdrawable.

6. Marketing. Promotional email, SMS or WhatsApp messages are sent only where the salon has a valid, separate marketing permission or another lawful basis confirmed by its legal review. Marketing consent is optional and is not a condition of booking. Customers can withdraw it at any time using the unsubscribe or contact method provided.

7. Sharing. Information may be shared with service providers who support hosting, booking, payment, email, SMS, WhatsApp, analytics or customer support, only to the extent needed and under appropriate contractual and security safeguards. The salon does not sell customer personal data. Disclosures may also be required by law or necessary to protect rights and safety.

8. Cross-border transfers. If a provider stores or accesses information outside Kenya, the salon will assess the transfer and put in place safeguards required by Kenyan law. Provider and hosting locations must be documented before publication.

9. Security. The salon uses access controls, role permissions, authentication safeguards, audit records and technical protections appropriate to the risk. No online system can promise absolute security. Suspected incidents are handled under the incident response procedure.

10. Retention. Information is retained only as long as necessary for the stated purpose, legal obligations, dispute handling and legitimate business records. The detailed schedule is in the data retention policy. Expired data is securely deleted or anonymised where appropriate.

11. Rights. Subject to applicable law, individuals may request access, correction, deletion, restriction, objection or portability where available, and may withdraw consent. Requests can be sent to [PRIVACY CONTACT]. Identity verification may be required. The salon will respond within applicable legal time limits.

12. Children. A parent or lawful guardian must make bookings and provide information for a child where required. The salon must assess age-appropriate consent and parental authority before processing children''s personal data. Do not use children''s information for marketing without a separately verified lawful basis and appropriate guardian permissions.

13. Complaints. Individuals may contact the salon privacy contact first and may also contact the Office of the Data Protection Commissioner in Kenya where appropriate.

14. Updates. This notice is versioned. Material changes will be communicated and, where required, fresh consent will be requested.

Before publication, insert the controller''s legal identity and contacts, confirm ODPC registration obligations, vendor list, hosting countries, lawful bases and rights-request workflow with a Kenyan privacy professional.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'data_retention','Data Retention and Deletion Schedule','LILLAND SALON — DATA RETENTION AND DELETION
Draft for Kenyan privacy and tax review. Not effective until approved and published.

1. Principle. Keep personal information only for as long as it is needed for the purpose collected, legal and accounting obligations, security, or the establishment and defence of legal claims. The salon must document the applicable retention period for each record type.

2. Proposed schedule for review.
- Uncompleted guest booking and claim data: retain only for the short period needed to complete or resolve the booking, then delete or anonymise promptly after expiry, subject to payment disputes and audit requirements.
- Appointment and service records: retain for the period required for customer service, accounting, dispute handling and applicable limitation periods; owner and accountant must set the exact period.
- Payment, receipt, refund and tax records: retain for the period required by Kenyan tax and accounting law, as confirmed by the salon accountant.
- Marketing consent and opt-out records: retain while marketing is active and keep a minimal suppression record as needed to honour opt-outs.
- Customer account and preferences: retain while the account is active; review inactive accounts periodically and delete or anonymise when no longer necessary.
- Complaints, incidents and legal claims: retain until resolution and for the documented legal or regulatory period.
- Staff and payroll records: retain under applicable employment, tax and social-security requirements; set exact periods with the accountant and HR adviser.
- Security and access logs: retain for a documented security period proportionate to risk, then rotate or anonymise.

3. Legal holds. Do not delete records subject to a lawful investigation, audit, complaint, litigation or preservation request. Restrict access while the hold applies.

4. Deletion. Deletion requests must be identity-checked and assessed against statutory retention duties and other lawful grounds. Where deletion is not possible, explain the reason and restrict further use where appropriate.

5. Secure disposal. Electronic records should be securely deleted or irreversibly anonymised. Paper records should be securely destroyed. Backups should age out under a documented schedule and must not be used to restore deleted records except for disaster recovery, with deletion reapplied.

6. Responsibility. The owner appoints a person responsible for the schedule. System administrators implement approved retention jobs; staff must not export or retain personal data on personal devices.

7. Review. Review the schedule at least annually and whenever the salon changes providers, services or legal requirements.

Before publication, replace the proposed categories with exact approved durations after advice from the salon accountant and Kenyan privacy counsel. This draft deliberately does not invent statutory retention periods.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'customer_communications','Service Communications and Contact Preferences','LILLAND SALON — CUSTOMER COMMUNICATIONS
Draft for owner review. Not effective until approved and published.

1. Service messages. The salon may send booking confirmations, appointment changes, reminders, payment status, receipts, service follow-ups requested by the customer, safety notices and responses to enquiries using the contact channel supplied for the booking.

2. Channels. Depending on availability and customer preference, messages may be sent by email, SMS, telephone or WhatsApp. The salon should identify itself clearly and provide a way to contact reception.

3. Accuracy. Customers should keep their email address and telephone number current. The salon is not responsible for a message that cannot be delivered because contact details are incorrect, but it should provide an alternative way to check booking status.

4. Marketing separation. Service messages are distinct from promotional messages. A customer may receive necessary booking communications without agreeing to marketing. Marketing permission is optional and managed under the separate marketing consent policy.

5. Contact preferences. Customers may update non-essential contact preferences in their account or by contacting reception. A preference must not prevent essential messages needed to fulfil or change an appointment.

6. Message frequency. Reminders should be limited to a reasonable schedule approved by the owner. The salon should not send repeated or excessive messages.

7. Third-party providers. Messaging providers may process delivery information on the salon''s behalf. Their use must be covered by privacy and security review.

8. Errors and opt-outs. Customers should report messages sent to the wrong person. Marketing opt-outs must be honoured promptly. Service communications may continue where necessary for an existing booking or legal obligation.

Before publication, confirm the approved provider list, reminder schedule, contact channels, sender identity and privacy contact.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'marketing_consent','Optional Marketing Consent Notice','LILLAND SALON — OPTIONAL MARKETING CONSENT
Draft for Kenyan privacy review. Not effective until approved and published.

By selecting the separate, unticked marketing option, I agree that Lilland Salon may use the contact details I provide to send me salon news, offers, promotions, loyalty information, new-service announcements and occasional marketing messages by the channels I select, such as email, SMS or WhatsApp.

This permission is optional. It is not required to make or keep an appointment, receive a service, create an account or use the customer dashboard. If I do not select it, I will still receive necessary messages about bookings, payments, account security and customer support.

I can withdraw this permission at any time by using the unsubscribe instructions in a message, changing my account preferences where available, or contacting [VERIFIED PRIVACY CONTACT]. Withdrawal does not affect processing already carried out lawfully before withdrawal.

The salon will record the version of this notice, the date and time of my choice, the channel and the source of the permission. The salon will not treat silence, a pre-ticked box or acceptance of booking terms as marketing consent.

The salon''s legal identity and privacy contact are: [LEGAL BUSINESS NAME] / [PRIVACY CONTACT].

Before publication, confirm the legal controller identity, chosen channels, opt-out route, messaging vendors and evidence retention with a Kenyan privacy professional.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'cookie_notice','Cookie and Similar Technologies Notice','LILLAND SALON — COOKIE AND SIMILAR TECHNOLOGIES NOTICE
Draft for technical and Kenyan privacy review. Not effective until approved and published.

1. Scope. This notice explains how the Lilland Salon website and booking system may use cookies, local storage, pixels and similar technologies.

2. Essential technologies. Technologies needed for login, account security, session continuity, fraud prevention, booking steps and accessibility may be used to provide the service. These should be limited to what is necessary.

3. Optional analytics and marketing. Non-essential analytics, advertising or tracking technologies must not be activated until the salon has identified them, explained their purpose and obtained any consent required by law. They must respect a user''s choice.

4. Preferences. The site may store a theme, density, text-size or accessibility preference on the user''s device or account. These preferences are not advertising consent.

5. Third parties. Any analytics, embedded content or marketing provider must be listed with its purpose, data categories and relevant transfer information. Do not enable an unreviewed tracking script.

6. Managing choices. Users should be able to change optional cookie choices through a clear settings control. Browser controls may also be available, although disabling essential cookies can affect sign-in and booking functionality.

7. Updates. This notice should be updated whenever the technology stack or provider list changes.

Before publication, the developer and privacy adviser must inventory actual cookies and local-storage keys, identify providers and domains, classify each technology and implement a consent mechanism. Do not claim analytics or advertising cookies are used until verified.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'incident_response','Personal Data Incident and Breach Response','LILLAND SALON — PERSONAL DATA INCIDENT RESPONSE
Draft for Kenyan privacy and security review. Not effective until approved and published.

1. Report immediately. Any staff member or provider who suspects loss, unauthorised access, disclosure, alteration, ransomware, account compromise, misdirected message or device loss involving salon data must report it immediately to [INCIDENT CONTACT]. Do not conceal, delete evidence or attempt an unauthorised fix.

2. Contain safely. The incident lead should limit further access, revoke compromised sessions or credentials where appropriate, isolate affected systems and preserve relevant logs. Do not destroy evidence or disrupt payment and booking records unnecessarily.

3. Record facts. Open an incident record with discovery time, reporter, systems and data involved, affected people, likely cause, containment actions, evidence, decisions and follow-up owners.

4. Assess risk. Determine whether personal data was involved, categories and approximate number of people, sensitivity, likelihood and severity of harm, encryption status, recipients and cross-border exposure. Consult the privacy lead and technical provider.

5. Notifications. The salon''s privacy lead and Kenyan legal adviser must determine whether notification to the Office of the Data Protection Commissioner and affected individuals is required, and meet the applicable legal deadlines. Do not delay escalation while waiting for perfect information. Record the reason for every notification decision.

6. Customer support. Provide affected people with clear information, protective steps and a contact point where notification is required. Do not disclose another person''s information in the process.

7. Recovery. Restore from verified backups, rotate credentials, patch vulnerabilities, test controls and monitor for recurrence. Confirm that bookings and payments reconcile before resuming affected operations.

8. Review. Conduct a post-incident review, document root cause, impact, remedial action and lessons. Update training and risk assessments.

9. Confidentiality. Share incident details only with people who need them to respond. Staff must not post details on social media or personal messaging groups.

Before publication, name the incident lead and alternate, verify provider escalation contacts, prepare regulator/customer notice templates and confirm the current statutory reporting requirements with Kenyan counsel.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'tips','Tips and Gratuities Policy','LILLAND SALON — TIPS AND GRATUITIES
Draft for owner, payroll and Kenyan tax review. Not effective until approved and published.

1. Voluntary. Tips are optional. A customer is never required to tip and must not receive a lower standard of service for declining.

2. Transparency. Any suggested tip amount or percentage must be clearly labelled optional and must not be preselected. A tip must be separate from the service price and taxes or fees.

3. Allocation. The salon must publish how tips are attributed to an individual stylist or shared team pool, including treatment of card, M-Pesa and cash tips. The allocation method must be consistent and accessible to staff.

4. Records. Tips should be recorded separately from service revenue and linked to the payment or cash reconciliation record where practicable. Corrections require an audit trail.

5. Payout. The owner and payroll adviser must define the payout frequency, eligible recipients, treatment of refunds and chargebacks, and any lawful deductions. No deduction should be made without a lawful basis and clear disclosure.

6. No coercion. Staff must not pressure customers, solicit tips aggressively or imply that a tip is required to receive preferred treatment.

7. Disputes. Staff may raise allocation or payout concerns confidentially with management. The salon will review source records and provide a reasoned response.

Before publication, confirm the tip pooling model, payout timing, payroll and tax treatment with a Kenyan accountant and employment adviser.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'staff_hours_overtime','Staff Working Hours, Attendance and Overtime','LILLAND SALON — STAFF HOURS, ATTENDANCE AND OVERTIME
Draft for Kenyan employment-law and HR review. Not effective until approved and published.

1. Scope. This policy applies to employees and, where contractually appropriate, other workers engaged by Lilland Salon. Individual contracts and applicable law prevail where they provide greater rights.

2. Schedules. Work schedules, branch assignments, rest days and expected hours should be communicated in advance through the approved workforce system or written notice. Changes should be recorded and acknowledged.

3. Attendance. Staff should record their own arrival, breaks and departure using the approved attendance process. No person may clock in or out on behalf of another person except through an authorised correction workflow with an audit record.

4. Breaks and rest. Breaks and rest periods will be provided in accordance with Kenyan law and the applicable contract. The salon must set branch-specific schedules and ensure adequate cover without denying statutory entitlements.

5. Overtime. Overtime must be authorised in advance except where an emergency requires immediate work. All actual additional hours must be recorded and reviewed. Pay or time off treatment must comply with law and the employment agreement.

6. Late attendance and missed clock-ins. Staff should notify the manager promptly. Corrections must include the reason, supporting information where available, reviewer and audit trail. No manager should silently edit attendance records.

7. Leave and time off. Requests should be submitted through the approved workflow. Approval depends on entitlement, notice, operational cover and applicable law. Statutory leave rights are not removed by this policy.

8. Safety. Staff must follow hygiene, product handling, equipment and workplace safety instructions. Report injuries, unsafe conditions and harassment promptly.

9. Records and privacy. Attendance and workforce records are access-controlled and retained under the data retention schedule. Staff may request correction through the designated manager.

10. Fair treatment. Scheduling, overtime, leave and discipline must be applied consistently and without unlawful discrimination or retaliation.

Before publication, insert approved opening hours, role-specific schedules, break rules, overtime rates, leave procedures and escalation contacts. Review against the Employment Act, Wage Orders and current Kenyan requirements.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'commissions','Staff Commission and Incentive Policy','LILLAND SALON — COMMISSION AND INCENTIVES
Draft for owner, payroll and Kenyan tax review. Not effective until approved and published.

1. Purpose. Commission recognises eligible service work and approved sales or performance incentives. Each staff member''s written contract or signed commission schedule must state the applicable arrangement.

2. Calculation basis. The salon must define whether commission is based on gross service value, net service value, discounts, refunds, tips, taxes or product sales. The system''s configured calculation must match the signed schedule and be explained to staff.

3. Attribution. A completed appointment is attributed using the verified staff and service records. Shared services, substitutions, assistants and corrections require an approved allocation rule.

4. Earning and payment. The salon must define when commission is earned, when it becomes payable, the payroll period and the treatment of cancellations, no-shows, refunds and chargebacks. No earned commission may be withheld contrary to law or contract.

5. Adjustments. Adjustments must include a reason, supporting record, actor and approval. Staff must not approve their own commission adjustments.

6. Visibility. Staff should be able to inspect their relevant commission statement, including service, date, calculation basis and adjustments, subject to privacy controls.

7. Disputes. Staff may raise a calculation dispute with management. The salon should investigate the source appointment, payment and calculation records and respond in writing.

8. Tax and deductions. Payroll treatment, statutory deductions and reporting must be confirmed with the salon accountant. This policy does not authorise unlawful deductions.

Before publication, attach the actual signed commission schedules, rates, calculation formula, payroll dates, refund treatment and tax treatment. Do not use this draft as a substitute for an employment contract.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'complaints','Customer Complaints and Service Recovery','LILLAND SALON — CUSTOMER COMPLAINTS AND SERVICE RECOVERY
Draft for owner review. Not effective until approved and published.

1. Welcome feedback. Customers may raise a concern in person, by telephone, email, WhatsApp or through an approved website channel. Staff should listen respectfully and avoid arguing or blaming.

2. Acknowledge. The salon should acknowledge a complaint promptly, record the date, channel, booking reference, issue and preferred contact method, and explain the next step.

3. Safety or injury. Any report of injury, allergic reaction, product reaction, infection concern or immediate safety risk must be escalated to the manager promptly. Staff should stop or adapt the service where necessary and advise the customer to seek appropriate medical care when warranted. Do not diagnose.

4. Investigation. The manager should review the booking, service notes, products used, staff account and customer explanation. Collect only relevant information and restrict access.

5. Resolution. Depending on the facts and applicable law, possible remedies may include an explanation, correction, repeat service, partial or full refund, or another agreed remedy. Do not promise a remedy outside delegated authority.

6. Timelines. The owner must set and publish a target acknowledgement and resolution timeframe. Complex matters should receive progress updates.

7. Escalation. Unresolved complaints may be escalated to the owner. A staff member who is the subject of a complaint should not be the sole decision-maker.

8. Fairness and non-retaliation. Customers may complain without being threatened or treated unfairly. Staff may also raise concerns through the workforce process.

9. Records. Keep a proportionate complaint record, decision, approval, communication and any service recovery action under the retention schedule.

Before publication, set actual response targets, verified contact channels, escalation names and remedy approval limits.',false,now());
perform public.save_salon_policy_for_salon('b147c208-9f55-4275-a97e-bf2873429b69'::uuid,'ced144e4-999a-4117-8515-7a472afbf201'::uuid,'promotions_referrals','Promotions, Discounts and Referrals','LILLAND SALON — PROMOTIONS, DISCOUNTS AND REFERRALS
Draft for owner and Kenyan consumer-law review. Not effective until approved and published.

1. Clear offers. Every promotion must state the eligible services or products, customer eligibility, start and end dates, available quantity where limited, redemption steps and any exclusions before a customer commits.

2. Honest prices. The salon must not misrepresent a discount, original price, scarcity or benefit. Displayed prices and promotion terms must be accurate and consistent across booking, receipts and staff communications.

3. Combining offers. State whether an offer can be combined with another promotion, loyalty reward, referral benefit or staff discount. Do not decide this ad hoc at checkout.

4. Referral rewards. Explain who qualifies as a referrer and new customer, when a reward is earned, how it is delivered, expiry and restrictions. Rewards must not be issued for fake, self-referrals or abusive accounts.

5. Loyalty. Points and rewards follow the published loyalty rules. The salon should show point balances, expiry and redemption conditions. A reward must not be represented as cash unless it is redeemable as cash.

6. Changes and withdrawal. The salon may end a promotion prospectively, but must honour valid redemptions already accepted, subject to the stated terms and applicable law.

7. Consent. Promotional communications require separate marketing permission where required. Entering a referral code or taking part in a promotion does not automatically subscribe a customer to marketing.

8. Staff controls. Discounts, complimentary services and reward adjustments must follow role permissions and approval limits with an audit record.

Before publication, attach each live offer''s exact terms, dates, discount basis, referral reward value, expiry and eligibility. Confirm loyalty settings and Kenyan consumer-protection requirements.',false,now());
end;
$seed$;
commit;

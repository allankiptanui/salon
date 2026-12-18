# Independent marketplace payment gateway adapter contract

This document defines the gateway-neutral contract for Lilland's independent-professional booking payments. It does not select or activate a payment provider. M-Pesa/Daraja remains deferred.

## 1. Current state

The live Lilland Salon Supabase project already has a separate independent-booking payment ledger:

- `independent_appointment_payment_intents`
- `independent_appointment_payments`
- `independent_appointment_refunds`
- `independent_provider_settlements`
- `independent_payment_webhook_inbox`
- `independent_appointment_payment_events`

The ledger is isolated from salon appointment payments and provider subscription payments. Direct `anon`/`authenticated` table access is revoked. Server-side operations are required. The rollback-only payment acceptance test verifies intent creation, capture synchronization, settlement, refund limits, webhook idempotency and append-only audit.

**Not implemented or enabled yet:** customer checkout, a live provider adapter, gateway callback routes for independent marketplace payments, live receipts, and real settlement execution. No independent marketplace payment has been charged or marked paid.

## 2. Payment purposes and amount rules

The adapter must support the business rules selected for each booking without hardcoding gateway-specific behavior into booking RPCs.

Payment purposes:
- `deposit`: an agreed advance amount before the appointment.
- `balance`: the remaining amount due after the deposit.
- `full`: the full booking amount in one charge.
- `travel_fee`: a separate travel amount if the approved business flow collects it separately.

Rules:
1. The server calculates the amount from the appointment and its immutable price/travel-fee snapshots. Never trust amount or currency submitted by the browser.
2. All values use integer minor units (KES cents) and an explicit currency code.
3. The current 30% deposit is a historical business preference, not a live charging rule. Confirm the actual deposit policy before enabling charges.
4. Commission defaults to zero. Do not calculate or deduct commission until the marketplace commission rule, rate, tax treatment and settlement responsibility are approved.
5. The payment provider is not allowed to alter the appointment's booking status directly. Payment status and booking status are separate state machines.
6. A booking must not be shown as paid based on a browser redirect, query parameter, client callback or provider checkout success page. Only a verified server-side provider event can confirm capture.

## 3. Server-side adapter interface

Implement a provider-specific adapter behind a common server-only interface after the provider is selected.

Conceptual contract:

```ts
type PaymentPurpose = 'deposit' | 'balance' | 'full' | 'travel_fee';

type CreateCheckoutInput = {
  paymentIntentId: string;
  appointmentId: string;
  amountMinor: number;
  currencyCode: string;
  purpose: PaymentPurpose;
  customerReference: string;
  returnUrl: string;
  callbackUrl: string;
  idempotencyKey: string;
};

type CheckoutResult = {
  providerCheckoutReference: string;
  checkoutUrl?: string;
  expiresAt?: string;
  providerMetadata: Record<string, unknown>; // redacted, non-secret only
};

type VerifiedPaymentEvent = {
  providerEventId: string;
  eventType: string;
  providerTransactionId: string;
  providerCheckoutReference?: string;
  amountMinor: number;
  currencyCode: string;
  outcome: 'authorized' | 'captured' | 'failed' | 'refunded';
  occurredAt: string;
  redactedPayload: Record<string, unknown>;
};

interface IndependentPaymentProviderAdapter {
  createCheckout(input: CreateCheckoutInput): Promise<CheckoutResult>;
  verifyWebhook(rawBody: string, headers: Headers): Promise<VerifiedPaymentEvent>;
  requestRefund(input: {
    providerTransactionId: string;
    amountMinor: number;
    currencyCode: string;
    idempotencyKey: string;
    reason: string;
  }): Promise<{ providerRefundReference: string }>;
}
```

This is an architectural contract, not an implemented TypeScript export. The selected provider's actual API shape must be mapped into it. Provider credentials must be read only in server code.

## 4. Checkout lifecycle

1. Customer opens a confirmed booking's payment step.
2. Server authenticates the customer and verifies ownership of the booking.
3. Server reloads the authoritative booking price, travel-fee snapshot, currency and current payment ledger state.
4. Server calculates the amount under the approved deposit/balance policy.
5. Server creates an idempotent payment intent with a unique key. Repeated client requests return the existing intent rather than creating a second charge.
6. Server asks the selected adapter to create a checkout session and stores only the provider reference and redacted metadata.
7. Customer is redirected to the provider checkout or follows its approved payment flow.
8. Browser return page displays “payment processing” until the server has verified the provider callback.
9. Provider webhook endpoint verifies the raw-body signature/authentication, timestamp/replay controls and event shape.
10. Server stores the provider event in the webhook inbox using the provider's unique event ID. Duplicate events are acknowledged idempotently.
11. A verified event updates the payment transaction and intent through allowed state transitions. Captured amount/currency must match the intent exactly.
12. Receipt is issued only after verified capture. Booking status is not changed by an unverified payment event.

## 5. Refunds and settlement

- Refund requests must be authenticated and authorized. The server verifies the amount does not exceed the captured, unrefunded balance.
- Provider refund calls use their own idempotency key. A refund is not complete until the provider confirms it.
- Every refund transition is appended to the payment event history.
- Provider settlement records snapshot gross, commission and provider net amounts in the payment currency.
- Commission remains zero until approved. No default rate or marketplace take-rate is implied.
- Settlement batches require reconciliation against provider transaction references and actual bank/mobile-money payout evidence.
- Disputes, chargebacks and failed settlement recovery must be added to the chosen gateway's adapter and operations runbook.

## 6. Webhook security requirements

- Use HTTPS only.
- Verify the provider signature using the provider's prescribed algorithm and raw request body. Never trust parsed JSON alone.
- Enforce timestamp tolerance and replay protection where the provider supports it.
- Store the provider's event ID with a unique constraint; repeated callbacks must not duplicate ledger entries.
- Store a payload hash and redacted payload only. Never store card data, PINs, passwords, access tokens, full authorization headers or raw secrets.
- Validate provider transaction reference, payment intent, appointment, amount, currency and event state before changing the ledger.
- A callback that cannot be correlated is quarantined for review; it must not mark any booking paid.
- Return success to the provider only after the event is safely recorded or recognized as a duplicate.

## 7. Gateway selection checklist

Before implementation, compare candidates against these requirements:

- Kenya merchant onboarding and settlement eligibility for the provider type (salon vs independent professional).
- KES collection and payout support.
- Mobile money and card coverage required by the business.
- Support for deposits, balance payments and refunds.
- Signed webhooks, unique event IDs and reliable retry semantics.
- Idempotent checkout and refund operations.
- Provider settlement model: direct provider payouts, marketplace split settlement or platform collection followed by payouts.
- Fees, settlement timing, chargeback/dispute support and refund fees.
- Sandbox availability and quality of test tooling.
- Compliance, data residency and merchant documentation requirements.

Do not select a provider based only on API convenience. Marketplace split settlement and merchant-of-record obligations can change the legal and operational model.

## 8. Environment variables

No provider-specific payment credentials are added to `.env.example` yet because no gateway has been selected. Once approved, add only the exact variables required by that provider, for example:
- Provider API key / secret.
- Webhook signing secret.
- Merchant or business account identifier.
- Environment selector (sandbox/production).
- Callback base URL if the adapter requires one.

Do not create generic variables with invented names before the provider and API contract are known. Do not enter M-Pesa credentials while that integration is on hold.

## 9. Activation gates

A live gateway must not be activated until all of these are complete:

- Gateway selected and commercial fees/settlement model approved.
- Deposit, balance, travel-fee and cancellation/refund policy confirmed.
- Server-only environment variables configured separately for Preview and Production.
- Sandbox checkout and webhook tests pass.
- Duplicate callbacks, wrong amount/currency, expired checkout, late capture, refund failure and timeout cases pass.
- Receipts and provider statements reconcile to captured amounts.
- Security review and explicit production activation approval are complete.

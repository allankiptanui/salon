# Phase D — Customer Experience Review and Hardening

**Target branch:** `phase-2-payment-completion`  
**Scope:** Customer booking, family/dependent booking, appointments, reviews and waitlist  
**Deployment:** No manual deployment, promotion or merge  
**Payments:** M-Pesa remains disabled; cash-at-reception instructions remain authoritative

## Verified in source

- Customer booking wizard uses a four-step service, stylist, date/time and review journey.
- Branch-specific and salon-wide service availability is resolved by the booking API.
- The customer sees an age-based server quote before booking.
- Stylist choices include verified review sample size and service-specific duration signals.
- Saved family profiles can be selected as service recipients; the server independently verifies guardian ownership and recalculates age from stored date of birth.
- Booking confirmation communicates pending/deposit state and offers calendar export.
- Customer appointments support cancellation eligibility, rescheduling, payment history, tips and verified reviews.
- Customers can manage family profiles, favourites, rewards and a customer waitlist.
- Review creation is restricted to the authenticated customer and completed appointments; moderation is role/branch checked.

## Hardening completed during review

- Added a shared calendar-date age calculation helper with strict date validation and birthday-boundary tests.
- Selecting a saved family profile without a date of birth now clears the age field so a previous dependent's age cannot be reused accidentally.
- Returning from a dependent profile to the account holder restores the adult default age.
- Availability requests now use an AbortController so a slower response for an old date/stylist cannot overwrite the latest selection.
- Invalid age/no-service states clear stale price-loading state.

## Acceptance outstanding

- Browser-test all four booking steps on desktop, tablet and narrow mobile.
- Verify changing family recipients never carries over another recipient's age or name.
- Verify DOB-derived age immediately before, on and after the birthday.
- Rapidly change branch, stylist and date while availability is loading; only the latest result may be displayed.
- Verify a stale slot cannot be confirmed after availability changes.
- Verify retries after a network interruption do not create duplicate appointments.
- Verify customer cancellation/reschedule eligibility against the configured policy.
- Verify review eligibility, duplicate-review handling and moderation visibility.
- Verify customer waitlist offers expire safely and only become appointments after acceptance.
- Verify payment instructions never imply M-Pesa is available.

## Limitations

- No authenticated browser session or local runtime was available during this repository review.
- Email verification and SMS OTP remain on hold; temporary signup auto-confirms email and does not prove ownership.
- SMS, WhatsApp and email delivery require provider credentials, sender configuration and callback/dispatcher setup.
- M-Pesa remains on hold.

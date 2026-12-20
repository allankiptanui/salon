# Phase 2D Sequence 68 — private SECURITY DEFINER API-role and booking-read scope audit

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Catalog inventory

- 56 SECURITY DEFINER functions exist in the `private` schema.
- 45 have an empty search path; 11 use a non-empty, explicitly configured path and require continued per-function review.
- Five functions have anonymous EXECUTE. They are intentional public read projections: marketplace search, nearby search, booking options, individual reputation and batched reputation. Each uses an empty search path and filters to active, published/discoverable independent profiles/services and public location data.
- 37 functions have authenticated EXECUTE. The reviewed booking, destination, provider settings, moderation, review and customer functions derive the actor from `auth.uid()` or delegate to membership/profile authorization helpers.
- Sequences 59 and 66 removed unnecessary direct API-role execution from the private public-profile helper and verification-document existence helper respectively.

## Booking data visibility

`public.provider_account_has_access(uuid)` delegates to membership predicates that require the current authenticated user to have an active provider membership and an active, non-suspended/non-deleted profile.

The provider booking UI treats owner/admin/manager as mutation-capable and assistant as read-only. The current read RPCs permit any active provider member to list account bookings and open accepted/in-service booking details. Those detail and destination RPCs expose customer contact details and private mobile destination information only after booking acceptance, but do not distinguish an assistant from an owner/admin/manager or assigned professional.

This may be an intentional read-only assistant capability. It is a product privacy decision, not a confirmed authorization defect. No role change was made without the owner's direction.

## Live provider state

The current project has four active independent provider accounts, each with one active owner membership. There are zero professional profile rows and no active assistant memberships, so no current independent provider booking visibility was affected by this review.

## Disposition

- No broad private-schema ACL revocation was made because PostgREST exposed-schema configuration remains unavailable and some private functions are deliberate client-facing read surfaces.
- No booking or customer data changed.
- Existing function search paths, grants and RLS policies were not modified in this sequence.

## Acceptance limits

- Authenticated assistant vs assigned-professional booking detail and private-destination tests need isolated assistant/professional identities and bookings.
- The 11 non-empty-search-path SECURITY DEFINER functions still need a complete line-by-line review; the inventory count is not a proof that every reference is safe.
- PostgREST exposed-schema configuration still needs confirmation in Supabase API settings.

**Result:** Private SECURITY DEFINER API-role functions are catalogued and the remaining assistant booking-detail scope is explicitly identified for owner policy confirmation.

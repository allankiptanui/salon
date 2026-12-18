# Lilland location-based discovery architecture

## Architecture decision

Lilland adopts the publicly documented Tinder recommendation pattern for local discovery:

1. Location acquisition and normalization.
2. Geographic partitioning (Google S2 cell IDs / geoshards).
3. Candidate retrieval from only the relevant geographic partitions.
4. Hard eligibility filtering.
5. Lightweight candidate scoring.
6. Final ranking and reranking.
7. Paginated recommendation delivery, with interaction history used to avoid repetitive results.

This is an architectural adaptation, not a claim to reproduce Tinder's proprietary code, models, infrastructure configuration, or ranking weights.

## Provider responsibilities

- **Google Maps Platform:** address geocoding, place resolution and map presentation. The Google API key is server-only.
- **Supabase/Postgres:** authoritative provider, service, publication, availability, booking, consent and privacy data.
- **PostGIS:** authoritative geographic validation and current nearby-query execution.
- **PostGIS (current free-tier retrieval):** indexed geographic search, distance calculations and authoritative service-area validation.
- **Recommendation query (current):** eligibility filtering, distance/service relevance ordering and pagination directly over privacy-safe Supabase RPCs.
- **S2 and Elasticsearch 8 (upgrade stage):** add S2 cell routing and an Elasticsearch read index only after Lilland has sufficient traffic and an approved infrastructure budget. Neither is required for the current release.

## Request flow

1. Customer explicitly chooses device location or submits an address for geocoding.
2. The server calls Google Geocoding with Kenya country restriction. The browser never receives the Google server key.
3. Customer confirms one candidate; the app stores the selected coordinates in transient client state for the search request.
4. The current PostGIS RPC performs indexed radius/region retrieval and applies hard filters: published/discoverable profile, active provider, published active service, category, price, delivery mode and geographic eligibility.
5. Candidate results are enriched with current availability and authoritative service details from Supabase.
6. The current ranking orders eligible candidates using geographic proximity and available service relevance fields; future ranking signals can include verified quality, availability and customer-selected preferences once those data are reliable.
7. The app returns a paginated discovery feed. A customer can open a profile and book directly; a mutual-match requirement is not used.
8. At upgrade, add S2 cell routing and Elasticsearch behind the same retrieval interface, then progressively shift traffic after parity tests.

## Privacy and trust constraints

- Never index auth user IDs, provider account IDs, private mobile-base coordinates, private addresses, verification documents, private contact information or private storage paths in public search documents.
- Use opaque professional and service identifiers only where they are required to open public profile and booking flows.
- Do not store customer precise location as a permanent profile attribute by default. Do not send it to analytics or logs.
- Public mobile coverage is represented as region/radius summaries. The database remains responsible for validating the exact destination against the provider's service area at booking confirmation.
- Search results must be revalidated against current publication and provider state before they are shown or booked.
- Search-index lag must never permit a booking against a withdrawn service; booking RPCs remain authoritative.

## Rollout against current Lilland scale

The current release stays on the no-additional-infrastructure-cost path: Supabase Postgres/PostGIS performs nearby candidate retrieval and ranking through existing privacy-safe RPCs. No Elastic Cloud, self-hosted Elasticsearch, S2 service, queue service or other paid search infrastructure will be provisioned now.

When the business upgrades, add S2 cell routing and an Elasticsearch 8 read index behind a provider-independent retrieval interface. PostGIS remains the source of truth and booking-location validator during and after migration. This staged approach preserves the Tinder-inspired flow without introducing infrastructure bills before the product needs them.

## Google Maps configuration

Use Google's no-cost Maps Demo Key for development and evaluation. It supports Geocoding API v4 without a billing account, with a published limit of 100 requests per day per supported API. The demo key is for prototyping, not production. The endpoint uses Geocoding API v4 and `regionCode=KE`; this is a regional bias, not a hard guarantee that every result is inside Kenya. The customer must confirm a returned candidate. Keep `GOOGLE_MAPS_API_KEY` server-only; never use a `NEXT_PUBLIC_` prefix.

The endpoint is `POST /api/marketplace/geocode`. It returns up to five normalized candidates and does not persist the submitted address or coordinates. On upgrade, replace or upgrade the key to a standard restricted key and configure billing controls and quotas before production use.

## Acceptance criteria before production

- Test Nairobi, Mombasa, Kisumu and smaller-town address variants, including ambiguous estates and landmarks.
- Keep demo-key traffic within Google's 100-requests-per-day-per-API prototype quota; the demo key is not a production credential.
- Confirm candidate selection is explicit and no location is sent to Google until the customer requests address lookup.
- Confirm API errors, zero results, timeout, oversized input and missing credentials are handled.
- Confirm no API key, submitted address or exact customer coordinates appear in browser bundles, logs or public search projections.
- Test the discovery radius against known coordinates and compare PostGIS results with the eventual S2/Elasticsearch adapter.
- Load-test candidate retrieval and ranking before deciding when to activate Elasticsearch.
- Keep booking confirmation and mobile service-area validation in Supabase.

## Public technical references

- Google Maps Platform, [Maps Demo Key limits and eligibility](https://developers.google.com/maps/demo-key).
- Google Maps Platform, [Geocoding API v4 setup and Demo Key support](https://developers.google.com/maps/documentation/geocoding/get-api-key-v4).
- Tinder Engineering, [Geosharded Recommendations Part 1: Sharding Approach](https://medium.com/tinder/geosharded-recommendations-part-1-sharding-approach-d5d54e0ec77a).
- Tinder Engineering, [Geosharded Recommendations Part 2: Architecture](https://medium.com/tinder/geosharded-recommendations-part-2-architecture-3396a8a7efb).
- Tinder Engineering, [Tinder's migration to Elasticsearch 8](https://medium.com/tinder/tinders-migration-to-elasticsearch-8-1999748ed7f4).
- Tinder Engineering, [Solving How to Keep Recommendations Fresh for Active Users](https://www.lifeattinder.com/blog/solving-how-to-keep-recommendations-fresh).


## Current discovery ranking (free-tier release)

The current marketplace ranking is executed in Supabase/PostGIS before pagination, so the recommended feed keeps a consistent global order across pages:

1. **Service and professional relevance:** exact service-name match, exact professional-name match, name prefix, category, substring, headline, then biography. The database assigns descending relevance weights; broad biography matches are deliberately weaker.
2. **Proximity:** when a customer explicitly supplies coordinates, tie-break by distance to an active studio or meeting point only when its exact address is explicitly public. The numeric distance is used internally for ordering and is not returned.
3. **Experience tie-break:** years of experience is only a final tie-breaker, not a rating or a claim of verified quality.
4. **Stable tie-break:** service UUID provides deterministic ordering when the preceding signals are equal.

The ranking excludes private mobile-base coordinates and non-public studio coordinates. Mobile service-area eligibility remains enforced by the existing discovery predicate, but the private origin is not used as a ranking signal. No reviews, conversion, popularity, response-time or booking-success score is fabricated; those signals will be introduced only after reliable marketplace events and moderation rules exist.

The customer UI defaults to the database-ranked **Recommended** feed. Price and experience controls currently reorder only the results already loaded in the browser; they are explicitly labeled as loaded-result sorting and do not claim to globally reorder every result page. A future server-side sort contract should be added before describing those alternate sorts as global.

### Ranking evolution gates

- Add a verified-review aggregate only after independent booking completion, review eligibility, moderation and anti-manipulation rules are implemented.
- Add reliability/response signals only after sufficient event volume, a defined observation window, minimum sample thresholds and provider appeal/correction paths.
- Consider personalization only with explicit user controls and explainable opt-outs; do not infer sensitive traits.
- Keep PostGIS as the source of truth for geographic eligibility and booking validation. Introduce S2/Elasticsearch only after measured query latency, candidate volume and operational cost justify the upgrade.


## Verified marketplace reviews and provider reputation (v1)

Independent marketplace reputation is derived only from completed independent appointments. It is intentionally separate from the existing salon `appointment_reviews` system.

- A review requires an authenticated, active customer profile that owns the appointment.
- The appointment must be in `completed` state and have a recorded `service_ended_at`.
- One review is permitted per appointment. The provider profile owner and active members of the provider account cannot review their own provider account.
- New reviews enter `pending_review`. Only platform-admin moderation can publish, hide or reject them; moderation decisions are appended to an audit event table.
- Review and event tables have RLS enabled and no direct anon/authenticated table privileges. Clients use narrow RPCs.
- Public reputation includes only published reviews for completed appointments and currently published/discoverable profiles. Public review entries do not expose customer identity.
- To reduce repeat-customer rating manipulation, the aggregate uses only the latest published review from each distinct customer for a given professional. Individual eligible appointment reviews remain one-per-booking in the private review record.
- No review volume or rating is seeded. A professional with no approved reviews displays “No approved verified reviews yet,” not a zero-star score.
- Reviews are not used as a discovery ranking input until there is real approved review volume and a later ranking change is explicitly validated.

The v1 moderation queue is platform-admin-only. Automated abuse detection, provider responses, appeals and a more granular review rubric are future extensions; they must not silently change the verified-booking eligibility rule.


Marketplace result cards use the batch reputation RPC `get_independent_professional_reputations(uuid[])` to fetch approved ratings for up to 100 unique professional profiles in one request. Professionals with no approved reviews are labeled as having no approved verified reviews; they are not assigned a zero score. This read is display-only and does not alter discovery ranking.

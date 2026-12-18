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
- **S2:** geographic cell encoding and routing to the relevant search partitions.
- **Elasticsearch 8 (target retrieval index):** denormalized, privacy-safe listing documents, geo-filtered candidate retrieval and ranking features.
- **Recommendation service:** eligibility, score calculation, reranking and pagination.
- **Indexer/worker:** asynchronously projects approved listing changes from Postgres into the search index. The index is a read model, never the source of truth.

## Request flow

1. Customer explicitly chooses device location or submits an address for geocoding.
2. The server calls Google Geocoding with Kenya country restriction. The browser never receives the Google server key.
3. Customer confirms one candidate; the app stores the selected coordinates in transient client state for the search request.
4. The location layer calculates the S2 cell and neighbouring cells intersecting the selected search radius.
5. The retrieval adapter queries only the associated geoshards and applies hard filters: published/discoverable profile, active provider, published active service, category, price, delivery mode and geographic eligibility.
6. Candidate results are enriched with current availability and authoritative service details from Supabase.
7. Ranking and reranking order the eligible candidates using distance, service relevance, availability, quality/trust signals and customer-selected preferences.
8. The app returns a paginated discovery feed. A customer can open a profile and book directly; a mutual-match requirement is not used.

## Privacy and trust constraints

- Never index auth user IDs, provider account IDs, private mobile-base coordinates, private addresses, verification documents, private contact information or private storage paths in public search documents.
- Use opaque professional and service identifiers only where they are required to open public profile and booking flows.
- Do not store customer precise location as a permanent profile attribute by default. Do not send it to analytics or logs.
- Public mobile coverage is represented as region/radius summaries. The database remains responsible for validating the exact destination against the provider's service area at booking confirmation.
- Search results must be revalidated against current publication and provider state before they are shown or booked.
- Search-index lag must never permit a booking against a withdrawn service; booking RPCs remain authoritative.

## Rollout against current Lilland scale

The current implementation already has PostGIS-backed nearby discovery, radius filters, privacy-safe RPC projections, and server-side Google geocoding. Keep PostGIS as the active retrieval adapter while the listing volume and measured latency justify it.

The Tinder-style scale-out step is to add S2 cell routing and an Elasticsearch 8 read index behind a provider-independent retrieval interface. Do not introduce a paid Elastic Cloud deployment or recurring infrastructure cost until the owner approves the plan and credentials. The PostGIS implementation remains the fallback and correctness authority during migration.

## Google Maps configuration

Set `GOOGLE_MAPS_API_KEY` as a server-only environment variable in local development and the required Vercel environments. Enable the Geocoding API in Google Cloud and restrict the key to server-side use and the required API. Never use a `NEXT_PUBLIC_` prefix for this key.

The endpoint is `POST /api/marketplace/geocode`. It accepts an address, biases results to Kenya, returns up to five normalized candidates, and does not persist the submitted address or coordinates.

## Acceptance criteria before production

- Test Nairobi, Mombasa, Kisumu and smaller-town address variants, including ambiguous estates and landmarks.
- Confirm candidate selection is explicit and no location is sent to Google until the customer requests address lookup.
- Confirm API errors, zero results, timeout, oversized input and missing credentials are handled.
- Confirm no API key, submitted address or exact customer coordinates appear in browser bundles, logs or public search projections.
- Test the discovery radius against known coordinates and compare PostGIS results with the eventual S2/Elasticsearch adapter.
- Load-test candidate retrieval and ranking before deciding when to activate Elasticsearch.
- Keep booking confirmation and mobile service-area validation in Supabase.

## Public technical references

- Tinder Engineering, [Geosharded Recommendations Part 1: Sharding Approach](https://medium.com/tinder/geosharded-recommendations-part-1-sharding-approach-d5d54e0ec77a).
- Tinder Engineering, [Geosharded Recommendations Part 2: Architecture](https://medium.com/tinder/geosharded-recommendations-part-2-architecture-3396a8a7efb).
- Tinder Engineering, [Tinder's migration to Elasticsearch 8](https://medium.com/tinder/tinders-migration-to-elasticsearch-8-1999748ed7f4).
- Tinder Engineering, [Solving How to Keep Recommendations Fresh for Active Users](https://www.lifeattinder.com/blog/solving-how-to-keep-recommendations-fresh).

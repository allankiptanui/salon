import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type GoogleGeocodeResult = {
  placeId?: string;
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  types?: string[];
};

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: claimsData, error: claimsError } = await auth.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== 'string' || !userId) {
    return NextResponse.json({ error: 'Sign in to use provider location lookup.' }, { status: 401 });
  }

  const { data: profile, error: profileError } = await admin().from('profiles')
    .select('suspended_at,deleted_at')
    .eq('id', userId)
    .maybeSingle();
  if (profileError || !profile || profile.suspended_at || profile.deleted_at) {
    return NextResponse.json({ error: 'An active Lilland account is required.' }, { status: 403 });
  }

  if (!(await rateLimit(`${userId}:marketplace:geocode`, 20, 60_000))) {
    return NextResponse.json({ error: 'Too many address lookups. Wait and try again.' }, { status: 429 });
  }

  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'Google Maps geocoding is not configured.' }, { status: 503 });
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return NextResponse.json({ error: 'Request is too large.' }, { status: 413 });
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const address = typeof body === 'object' && body !== null && 'address' in body
    ? String((body as { address: unknown }).address).trim()
    : '';
  if (address.length < 5 || address.length > 300) {
    return NextResponse.json({ error: 'Enter an address between 5 and 300 characters.' }, { status: 400 });
  }

  try {
    const url = new URL(`https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(address)}`);
    url.searchParams.set('regionCode', 'KE');
    url.searchParams.set('languageCode', 'en');

    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.location,results.types'
      }
    });
    if (!response.ok) {
      return NextResponse.json({ error: 'Google Maps address lookup is temporarily unavailable.' }, { status: 502 });
    }

    const payload = await response.json() as { results?: GoogleGeocodeResult[] };
    const candidates = (payload.results ?? []).slice(0, 5).map((item) => ({
      place_id: item.placeId ?? '',
      formatted_address: item.formattedAddress ?? '',
      latitude: item.location?.latitude,
      longitude: item.location?.longitude,
      types: item.types ?? []
    })).filter((item) =>
      item.place_id.length > 0 && item.formatted_address.length > 0 &&
      typeof item.latitude === 'number' && Number.isFinite(item.latitude) &&
      typeof item.longitude === 'number' && Number.isFinite(item.longitude) &&
      item.latitude >= -90 && item.latitude <= 90 &&
      item.longitude >= -180 && item.longitude <= 180
    );

    return NextResponse.json({ candidates }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Address lookup timed out. Please try again.' }, { status: 504 });
  }
}

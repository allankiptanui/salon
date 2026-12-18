import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type GoogleGeocodeResult = {
  place_id: string;
  formatted_address: string;
  geometry: { location: { lat: number; lng: number } };
  types?: string[];
};

export async function POST(request: Request) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'Geocoding is not configured.' }, { status: 503 });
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
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', address);
    url.searchParams.set('components', 'country:KE');
    url.searchParams.set('region', 'ke');
    url.searchParams.set('language', 'en');
    url.searchParams.set('key', apiKey);

    const response = await fetch(url, { method: 'GET', cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      return NextResponse.json({ error: 'Address lookup is temporarily unavailable.' }, { status: 502 });
    }

    const payload = await response.json() as {
      status?: string;
      results?: GoogleGeocodeResult[];
    };
    if (payload.status === 'ZERO_RESULTS') {
      return NextResponse.json({ candidates: [] }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (payload.status !== 'OK' || !Array.isArray(payload.results)) {
      return NextResponse.json({ error: 'Google Maps could not verify that address.' }, { status: 422 });
    }

    const candidates = payload.results.slice(0, 5).map((item) => ({
      place_id: item.place_id,
      formatted_address: item.formatted_address,
      latitude: item.geometry.location.lat,
      longitude: item.geometry.location.lng,
      types: item.types ?? []
    })).filter((item) =>
      Number.isFinite(item.latitude) && Number.isFinite(item.longitude) &&
      item.latitude >= -90 && item.latitude <= 90 &&
      item.longitude >= -180 && item.longitude <= 180
    );

    return NextResponse.json({ candidates }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Address lookup timed out. Please try again.' }, { status: 504 });
  }
}

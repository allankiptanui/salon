import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { marketplaceClientKey, readMarketplacePublic } from '@/lib/marketplace/public-reads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 8_192) return NextResponse.json({ error: 'request_too_large' }, { status: 413 });
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  const result = await readMarketplacePublic(await createClient(), 'availability', body, marketplaceClientKey(request.headers));
  return NextResponse.json(result.ok ? { data: result.data } : { error: result.error }, {
    status: result.ok ? 200 : result.status,
    headers: { 'Cache-Control': 'private, no-store, max-age=0' }
  });
}

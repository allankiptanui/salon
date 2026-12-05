import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

type CookieToSet = { name: string; value: string; options: CookieOptions };

// Refreshes the session cookie and keeps logged-out visitors out of /app.
// Roles are enforced server-side (lib/session.ts).
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list: CookieToSet[]) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        }
      }
    }
  );
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims && request.nextUrl.pathname.startsWith('/app')) {
    const url = request.nextUrl.clone();
    const back = request.nextUrl.pathname + request.nextUrl.search;   // return here after signing in
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', back);
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = { matcher: ['/app/:path*', '/login', '/signup'] };

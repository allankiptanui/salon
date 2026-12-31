import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

type CookieToSet = { name: string; value: string; options: CookieOptions };

// Refreshes the session cookie and keeps logged-out visitors out of app workspaces.
// Roles and provider-account ownership are enforced server-side.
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
  const pathname = request.nextUrl.pathname;
  const protectedPath = pathname.startsWith('/app')
    || pathname === '/provider'
    || pathname.startsWith('/provider/')
    || pathname === '/platform-owner'
    || pathname.startsWith('/platform-owner/');
  if (!data?.claims && protectedPath) {
    const url = request.nextUrl.clone();
    const back = request.nextUrl.pathname + request.nextUrl.search;
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', back);
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = { matcher: ['/app/:path*', '/provider/:path*', '/platform-owner/:path*', '/login', '/signup'] };

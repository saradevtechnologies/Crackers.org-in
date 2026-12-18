import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { landingFor } from '@/lib/landing';
import { safeNext } from '@/lib/safe-next';

// /sell is public: signed-out visitors see how to join; the page itself handles signed-in sellers.
const PROTECTED = ['/checkout', '/orders', '/account', '/seller', '/admin'];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Refreshes an expired session and verifies the token locally (ES256 keys): no Auth round trip per request.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? { id: data.claims.sub } : null;

  const path = request.nextUrl.pathname;
  if (!user && PROTECTED.some((p) => path === p || path.startsWith(p + '/'))) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  // Signed-in admins and sellers don't need the login pages: straight to their dashboard.
  if (user && request.method === 'GET' && (path === '/login' || path.startsWith('/login/'))) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role === 'admin' || profile?.role === 'seller') {
      const to = NextResponse.redirect(new URL(landingFor(profile.role, safeNext(request.nextUrl.searchParams.get('next'), '')), request.url));
      response.cookies.getAll().forEach((c) => to.cookies.set(c)); // keep a refreshed session
      return to;
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons|img|manifest.webmanifest|sw.js|.well-known).*)'],
};

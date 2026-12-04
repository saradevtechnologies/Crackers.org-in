import { NextResponse, type NextRequest } from 'next/server';
import { getSession } from '@/lib/auth';
import { landingFor } from '@/lib/landing';
import { safeNext } from '@/lib/safe-next';

/** After an email-link login: admins and sellers to their dashboard, everyone else to `next` or the shop. */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const { profile } = await getSession();
  return NextResponse.redirect(new URL(landingFor(profile?.role, safeNext(url.searchParams.get('next'), '')), url.origin));
}

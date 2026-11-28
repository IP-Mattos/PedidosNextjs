import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_COOKIE, verifySessionToken } from '@/lib/auth'

const PUBLIC_ADMIN_PATHS = new Set(['/admin/login', '/api/admin/login'])

// Admin routes answer 404 unless the session cookie is valid, so the
// dashboard looks like a page that does not exist.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  if (PUBLIC_ADMIN_PATHS.has(pathname)) return NextResponse.next()
  if (await verifySessionToken(req.cookies.get(ADMIN_COOKIE)?.value)) return NextResponse.next()
  return NextResponse.rewrite(new URL('/__not-found', req.url), { status: 404 })
}

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*']
}

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_COOKIE, SESSION_TTL_SECONDS, checkPassword, createSessionToken } from '@/lib/auth'

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null)
  const password = form?.get('password')
  const remember = form?.get('remember') === 'on'

  if (typeof password !== 'string' || !checkPassword(password)) {
    // Slow down brute-force attempts.
    await new Promise((resolve) => setTimeout(resolve, 1500))
    return NextResponse.redirect(new URL('/admin/login?error=1', req.url), 303)
  }

  const response = NextResponse.redirect(new URL('/admin', req.url), 303)
  response.cookies.set(ADMIN_COOKIE, await createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    // "Remember me": persist the cookie for 30 days. Without it, the browser
    // clears the session cookie when it closes.
    ...(remember ? { maxAge: SESSION_TTL_SECONDS } : {})
  })
  return response
}

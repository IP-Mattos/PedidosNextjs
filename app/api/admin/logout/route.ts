import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_COOKIE } from '@/lib/auth'

export async function POST(req: NextRequest) {
  const response = NextResponse.redirect(new URL('/', req.url), 303)
  response.cookies.delete(ADMIN_COOKIE)
  return response
}

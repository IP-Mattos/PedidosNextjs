import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { BOT_USER_AGENT } from '@/lib/bots'
import { lookupNetwork } from '@/lib/network'

const ALLOWED_EVENTS = new Set([
  'Page View',
  'Page Exit',
  'Click',
  'Field Filled',
  'Field Changed',
  'JS Error',
  'Order Validated',
  'PDF Downloaded',
  'Validation Failed',
  'Form Reset'
])
const MAX_BODY_BYTES = 16384

const clip = (value: unknown, max: number) =>
  typeof value === 'string' && value.length > 0 ? value.slice(0, max) : null

// Vercel adds geolocation headers on every plan; the city is URI-encoded.
const geoHeader = (req: NextRequest, name: string) => {
  const value = req.headers.get(name)
  if (!value) return null
  try {
    return decodeURIComponent(value).slice(0, 100)
  } catch {
    return value.slice(0, 100)
  }
}

const firstMatch = (ua: string, rules: [RegExp, string][]) => rules.find(([pattern]) => pattern.test(ua))?.[1] ?? 'Other'

const parseUserAgent = (ua: string) => ({
  device: /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop',
  browser: firstMatch(ua, [
    [/Edg\//, 'Edge'],
    [/OPR\//, 'Opera'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Chrome\//, 'Chrome'],
    [/Firefox\//, 'Firefox'],
    [/Safari\//, 'Safari']
  ]),
  os: firstMatch(ua, [
    [/Windows/, 'Windows'],
    [/Android/, 'Android'],
    [/iPhone|iPad|iPod/, 'iOS'],
    [/Mac OS X/, 'macOS'],
    [/Linux/, 'Linux']
  ])
})

const sanitizeProps = (props: unknown) => {
  const clean: Record<string, string | number | boolean | null> = {}
  if (!props || typeof props !== 'object' || Array.isArray(props)) return clean
  for (const [key, value] of Object.entries(props).slice(0, 40)) {
    if (typeof value === 'string') clean[key.slice(0, 40)] = value.slice(0, 1000)
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) clean[key.slice(0, 40)] = value
  }
  return clean
}

export async function POST(req: NextRequest) {
  const raw = await req.text()
  if (raw.length > MAX_BODY_BYTES) return new NextResponse(null, { status: 413 })

  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw)
  } catch {
    return new NextResponse(null, { status: 400 })
  }

  const name = clip(body?.name, 50)
  const visitorId = clip(body?.visitorId, 64)
  const sessionId = clip(body?.sessionId, 64)
  if (!name || !ALLOWED_EVENTS.has(name) || !visitorId || !sessionId) {
    return new NextResponse(null, { status: 400 })
  }

  const userAgent = req.headers.get('user-agent') ?? ''
  if (!userAgent || BOT_USER_AGENT.test(userAgent)) return new NextResponse(null, { status: 204 })

  const db = await getDb().catch((error) => {
    console.error('track: database unavailable', error)
    return null
  })
  if (!db) return new NextResponse(null, { status: 204 })

  const ip = (req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim() || null
  const { device, browser, os } = parseUserAgent(userAgent)
  try {
    // Resolve the network owner once per IP: reuse a stored lookup when there is one.
    let network: string | null = null
    let networkRange: string | null = null
    if (ip) {
      const known = (await db`
        SELECT network, network_range FROM events WHERE ip = ${ip} AND network IS NOT NULL ORDER BY id DESC LIMIT 1`) as Record<
        string,
        string | null
      >[]
      if (known[0]) {
        network = known[0].network
        networkRange = known[0].network_range
      } else if (name === 'Page View') {
        const info = await lookupNetwork(ip)
        network = info.network
        networkRange = info.range
      }
    }

    await db`
      INSERT INTO events (
        name, visitor_id, session_id, path, props, context, country, region, city, postal_code,
        latitude, longitude, ip, network, network_range, user_agent, device, browser, os, referrer
      )
      VALUES (
        ${name}, ${visitorId}, ${sessionId}, ${clip(body.path, 200)}, ${JSON.stringify(sanitizeProps(body.props))}::jsonb,
        ${JSON.stringify(sanitizeProps(body.context))}::jsonb,
        ${geoHeader(req, 'x-vercel-ip-country')}, ${geoHeader(req, 'x-vercel-ip-country-region')},
        ${geoHeader(req, 'x-vercel-ip-city')}, ${geoHeader(req, 'x-vercel-ip-postal-code')},
        ${geoHeader(req, 'x-vercel-ip-latitude')}, ${geoHeader(req, 'x-vercel-ip-longitude')},
        ${ip}, ${network}, ${networkRange}, ${userAgent.slice(0, 500)}, ${device}, ${browser}, ${os}, ${clip(body.referrer, 300)}
      )`
  } catch (error) {
    console.error('track: insert failed', error)
  }
  return new NextResponse(null, { status: 204 })
}

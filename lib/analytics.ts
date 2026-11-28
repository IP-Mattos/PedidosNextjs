'use client'
import { track } from '@vercel/analytics'
import { BOT_USER_AGENT } from '@/lib/bots'

export type EventName =
  | 'Page View'
  | 'Page Exit'
  | 'Click'
  | 'Field Filled'
  | 'Field Changed'
  | 'JS Error'
  | 'Order Validated'
  | 'PDF Downloaded'
  | 'Validation Failed'
  | 'Form Reset'

type Primitive = string | number | boolean | null
type EventProps = Record<string, Primitive>

// Only business events go to Vercel Analytics; interaction detail stays in-app.
const VERCEL_EVENTS = new Set<EventName>(['Order Validated', 'PDF Downloaded', 'Validation Failed', 'Form Reset'])

const randomId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`

const storedId = (storage: Storage, key: string) => {
  try {
    const existing = storage.getItem(key)
    if (existing) return existing
    const id = randomId()
    storage.setItem(key, id)
    return id
  } catch {
    return randomId()
  }
}

// Automated browsers (deploy screenshots, crawlers, link previews) are not real visitors.
const isAutomated = () => navigator.webdriver === true || BOT_USER_AGENT.test(navigator.userAgent)

type NavigatorExtras = Navigator & {
  connection?: { type?: string; effectiveType?: string; downlink?: number; saveData?: boolean }
  deviceMemory?: number
  userAgentData?: {
    platform?: string
    getHighEntropyValues?: (hints: string[]) => Promise<Record<string, unknown>>
  }
}

let clientHints: EventProps = {}

// Chromium exposes the device model and OS version through client hints.
const loadClientHints = () => {
  const nav = navigator as NavigatorExtras
  nav.userAgentData
    ?.getHighEntropyValues?.(['model', 'platformVersion'])
    .then((values) => {
      clientHints = {
        deviceModel: typeof values.model === 'string' && values.model ? values.model : null,
        platformVersion: typeof values.platformVersion === 'string' ? values.platformVersion : null
      }
    })
    .catch(() => {})
}

const collectContext = (): EventProps => {
  const nav = navigator as NavigatorExtras
  const params = new URLSearchParams(window.location.search)
  const campaign: EventProps = {}
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref']) {
    const value = params.get(key)
    if (value) campaign[key] = value
  }
  return {
    url: window.location.href,
    screen: `${window.screen.width}x${window.screen.height}`,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    pixelRatio: window.devicePixelRatio,
    orientation: window.screen.orientation?.type ?? null,
    language: navigator.language,
    languages: navigator.languages?.join(',') ?? null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    connectionType: nav.connection?.type ?? null,
    connection: nav.connection?.effectiveType ?? null,
    downlinkMbps: nav.connection?.downlink ?? null,
    saveData: nav.connection?.saveData ?? null,
    deviceMemoryGb: nav.deviceMemory ?? null,
    cpuCores: navigator.hardwareConcurrency ?? null,
    touch: navigator.maxTouchPoints > 0,
    colorScheme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    installedApp: window.matchMedia('(display-mode: standalone)').matches,
    platform: nav.userAgentData?.platform ?? navigator.platform ?? null,
    ...clientHints,
    ...campaign
  }
}

if (typeof window !== 'undefined') loadClientHints()

// Sends the event to the in-app dashboard (and business events to Vercel Analytics).
// Never pass what the customer typed in name, address or phone.
export const trackEvent = (name: EventName, props: EventProps = {}) => {
  if (typeof window === 'undefined' || isAutomated()) return
  if (VERCEL_EVENTS.has(name)) track(name, props)

  const body = JSON.stringify({
    name,
    props,
    context: collectContext(),
    visitorId: storedId(localStorage, 'pedidos_visitor_id'),
    sessionId: storedId(sessionStorage, 'pedidos_session_id'),
    path: window.location.pathname,
    referrer: document.referrer || null
  })

  const sent = navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }))
  if (!sent) {
    fetch('/api/track', {
      method: 'POST',
      body,
      keepalive: true,
      headers: { 'Content-Type': 'application/json' }
    }).catch(() => {})
  }
}

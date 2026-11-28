'use client'
import { track } from '@vercel/analytics'

export type EventName = 'Page View' | 'Order Validated' | 'PDF Downloaded' | 'Validation Failed' | 'Form Reset'
type EventProps = Record<string, string | number | boolean | null>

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

// Sends the event to the in-app dashboard and to Vercel Analytics.
// Never pass customer name, address or phone in props.
export const trackEvent = (name: EventName, props: EventProps = {}) => {
  if (typeof window === 'undefined') return
  if (name !== 'Page View') track(name, props)

  const body = JSON.stringify({
    name,
    props,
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

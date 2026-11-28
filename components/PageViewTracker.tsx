'use client'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { trackEvent } from '@/lib/analytics'

const text = (value: string | null | undefined, max = 80) => (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

// Builds a readable field name such as "Bebidas: › Bebida" from the label of
// the field's section and the input's own placeholder.
const describeField = (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
  const section = text(el.closest('.mb-6')?.querySelector('label')?.textContent, 40)
  const own = 'placeholder' in el && el.placeholder ? el.placeholder : el.tagName === 'SELECT' ? 'tamaño' : el.type
  return section ? `${section} › ${own}` : own
}

// Fields whose typed content is customer personal data: track only whether they were filled.
const PRIVATE_SECTIONS = ['Nombre', 'Dirección', 'Teléfono']
const isPrivate = (field: string) => PRIVATE_SECTIONS.some((section) => field.startsWith(section))

export const PageViewTracker = () => {
  const pathname = usePathname()

  useEffect(() => {
    if (pathname.startsWith('/admin')) return

    const startedAt = Date.now()
    let maxScroll = 0
    let interactions = 0

    trackEvent('Page View')

    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight
      const percent = scrollable > 0 ? Math.round((window.scrollY / scrollable) * 100) : 100
      maxScroll = Math.max(maxScroll, Math.min(percent, 100))
    }

    const onClick = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest('button, a')
      if (!target) return
      interactions++
      trackEvent('Click', {
        target: text(target.textContent) || target.getAttribute('aria-label') || target.tagName.toLowerCase(),
        section: text(target.closest('.mb-6')?.querySelector('label')?.textContent, 40) || null
      })
    }

    const onFocusOut = (event: FocusEvent) => {
      const el = event.target
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return
      if (el instanceof HTMLInputElement && el.type === 'checkbox') return
      interactions++
      const field = describeField(el)
      trackEvent('Field Filled', {
        field,
        filled: el.value.trim() !== '',
        length: el.value.length,
        value: isPrivate(field) ? null : text(el.value, 120)
      })
    }

    const onChange = (event: Event) => {
      const el = event.target
      if (el instanceof HTMLSelectElement) {
        trackEvent('Field Changed', { field: describeField(el), value: el.value })
      } else if (el instanceof HTMLInputElement && el.type === 'checkbox') {
        trackEvent('Field Changed', { field: text(el.closest('.mb-6')?.querySelector('label')?.textContent, 40), value: el.checked })
      }
    }

    const onError = (event: ErrorEvent) =>
      trackEvent('JS Error', { message: text(event.message, 200), source: `${event.filename}:${event.lineno}:${event.colno}` })

    const onRejection = (event: PromiseRejectionEvent) =>
      trackEvent('JS Error', { message: text(String(event.reason), 200), source: 'unhandledrejection' })

    let exitSent = false
    const onExit = (event: Event) => {
      if (exitSent || (event.type === 'visibilitychange' && document.visibilityState !== 'hidden')) return
      exitSent = true
      trackEvent('Page Exit', { seconds: Math.round((Date.now() - startedAt) / 1000), maxScrollPercent: maxScroll, interactions })
    }
    const onReturn = () => {
      if (document.visibilityState === 'visible') exitSent = false
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('click', onClick, true)
    document.addEventListener('focusout', onFocusOut, true)
    document.addEventListener('change', onChange, true)
    document.addEventListener('visibilitychange', onExit)
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('pagehide', onExit)
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)

    return () => {
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('focusout', onFocusOut, true)
      document.removeEventListener('change', onChange, true)
      document.removeEventListener('visibilitychange', onExit)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('pagehide', onExit)
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [pathname])

  return null
}

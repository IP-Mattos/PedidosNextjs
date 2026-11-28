'use client'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { trackEvent } from '@/lib/analytics'

export const PageViewTracker = () => {
  const pathname = usePathname()

  useEffect(() => {
    if (pathname.startsWith('/admin')) return
    trackEvent('Page View')
  }, [pathname])

  return null
}

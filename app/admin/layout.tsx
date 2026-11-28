import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Panel',
  robots: { index: false, follow: false, nocache: true }
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className='min-h-screen bg-gray-50 text-gray-900'>{children}</div>
}

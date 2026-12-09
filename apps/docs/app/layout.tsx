import type { ReactNode } from 'react'
import { RootProvider } from 'fumadocs-ui/provider/next'

import { StaticSearchDialog } from '@/components/search'

import './global.css'

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        <RootProvider search={{ SearchDialog: StaticSearchDialog }}>
          {children}
        </RootProvider>
      </body>
    </html>
  )
}

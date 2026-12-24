'use client'

import { type ReactNode, useEffect, useRef } from 'react'

import { useAuth, usePathname } from '@payloadcms/ui'

/**
 * Asks Payload who is signed in when the admin panel moves to another page
 * with nobody in its state, registered as an admin provider by the plugin.
 * The adapter's sign-in form moves on without a page load, and Payload reads
 * the user only when the panel loads, so the account menu had no name.
 */
export function AdminUserSync({ children }: { children?: ReactNode }) {
  const { fetchFullUser, user } = useAuth()
  const pathname = usePathname()
  // Payload has asked for the page the panel loaded on.
  const askedFor = useRef(pathname)

  useEffect(() => {
    if (user || askedFor.current === pathname) return
    askedFor.current = pathname
    void fetchFullUser()
  }, [fetchFullUser, pathname, user])

  return children
}

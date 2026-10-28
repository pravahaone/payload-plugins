'use client'

import { useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { User } from '@pravahaone/payload-profile/types'
import { read } from '@pravahaone/shared'

/**
 * The key the signed-in member's document is cached under; a write that
 * changes it invalidates it. Any other read of `/users/me` on the page uses
 * the same key, so a refresh from either reaches both.
 */
export const CURRENT_USER_KEY = ['/users/me'] as const

const noSubscription = () => () => {}

// A refusal reads as signed out, so the header still paints; a network
// failure throws, and the query retries it.
const currentUser = async (): Promise<null | User> =>
  (await read<{ user?: null | User }>('/users/me'))?.user ?? null

/**
 * The signed-in member's document with this module's fields
 * (`/api/users/me`, under the collection's access), not Better Auth's
 * session user, which lacks them; or null. One query every caller shares,
 * read in the browser so pages stay static, and loading until hydrated: a
 * section hydrating after the header read the member must render what the
 * server did.
 */
export const useCurrentUser = (): {
  isLoading: boolean
  refresh: () => Promise<void>
  user: null | User
} => {
  const queryClient = useQueryClient()
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  )
  const { data, isPending } = useQuery({
    queryFn: currentUser,
    queryKey: CURRENT_USER_KEY,
  })
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: CURRENT_USER_KEY })
  return hydrated
    ? { isLoading: isPending, refresh, user: data ?? null }
    : { isLoading: true, refresh, user: null }
}

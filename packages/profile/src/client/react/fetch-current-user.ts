'use client'

import { useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { User } from '@pravahaone/payload-profile/types'
import { fetchJson } from '@pravahaone/shared'

/**
 * The query key of the signed-in member's document, shared by every read of
 * `/users/me`; a write invalidates it.
 */
export const CURRENT_USER_KEY = ['/users/me'] as const

const noSubscription = () => () => {}

// A refusal reads as signed out, so the header still paints; a network
// failure throws, and the query retries it.
const fetchCurrentUser = async (): Promise<null | User> =>
  (await fetchJson<{ user?: null | User }>('/users/me'))?.user ?? null

/**
 * Returns the signed-in member's document with this plugin's fields
 * (`/api/users/me`, under the collection's access), not Better Auth's session
 * user, which lacks them; or null. One query every caller shares, read in the
 * browser so pages stay static, and loading until hydrated: a section hydrating
 * after the header read the member must render what the server did.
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
    queryFn: fetchCurrentUser,
    queryKey: CURRENT_USER_KEY,
  })
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: CURRENT_USER_KEY })
  return hydrated
    ? { isLoading: isPending, refresh, user: data ?? null }
    : { isLoading: true, refresh, user: null }
}

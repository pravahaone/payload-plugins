'use client'

import { useEffect, useState } from 'react'
import {
  getAuthErrorPresentation,
  isReauthenticationRequiredError,
} from '@better-auth-ui/core'
import {
  useQueryClient,
  type MutationCacheNotifyEvent,
} from '@tanstack/react-query'

import { RecentSignInRequired } from '../../api/recent-sign-in-required'

/**
 * Returns whether a mutation just failed for want of a recent sign-in. The
 * account's own requests throw `RecentSignInRequired`; Better Auth refuses with
 * its own code, which a card of better-auth-ui's that shows its own prompt (an
 * error presented inline) keeps.
 */
export const isRecentSignInRefusal = (
  event: MutationCacheNotifyEvent,
): boolean => {
  if (event.type !== 'updated' || event.action.type !== 'error') return false
  const { error } = event.action
  return (
    error instanceof RecentSignInRequired ||
    (isReauthenticationRequiredError(error) &&
      getAuthErrorPresentation(event.mutation.options.meta) === 'toast')
  )
}

/**
 * Returns whether a change was just refused for want of a recent sign-in, for
 * the one dialog that answers it: read off the app's mutations as they fail,
 * so no form handles it.
 */
export const useSignInAgain = () => {
  const queryClient = useQueryClient()
  const [asked, setAsked] = useState(false)

  useEffect(
    () =>
      queryClient.getMutationCache().subscribe((event) => {
        if (isRecentSignInRefusal(event)) setAsked(true)
      }),
    [queryClient],
  )

  return { asked, dismiss: () => setAsked(false) }
}

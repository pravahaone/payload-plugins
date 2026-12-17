'use client'

import { useEffect } from 'react'
import { listAccountsOptions } from '@better-auth-ui/core'
import { listPasskeysOptions } from '@better-auth-ui/core/plugins/passkey'
import {
  hashKey,
  keepPreviousData,
  skipToken,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { authClient } from '@pravahaone/payload-profile/auth/client'
import type { User } from '@pravahaone/payload-profile/types'
import { requireFetchResult } from '@pravahaone/shared'

import { fetchOptionalSteps } from '../../api/optional-steps'
import type { OptionalStepsAnswer } from '../../lib/profile-enrichment'

const OPTIONAL_STEPS = ['/users/optional-steps'] as const

/**
 * Returns the member's optional steps as the server reads them
 * (`GET /api/users/optional-steps`), with links written for `locale`:
 * undefined until there is a member and an answer. The server makes the
 * reading, so the page, a mail and an app name the same steps.
 *
 * Read again when what it is made from changes: the member's document, and
 * the linked sign-ins and passkeys, which live in Better Auth's own tables
 * and are read under better-auth-ui's keys by the security cards.
 *
 * Takes a nullable `user`, so a caller invokes it on every render, the ones
 * before the session has loaded included.
 */
export const useOptionalSteps = (
  user: null | undefined | User,
  locale: string,
): { steps: OptionalStepsAnswer | undefined } => {
  const queryClient = useQueryClient()
  const id = user?.id
  const { data } = useQuery({
    placeholderData: keepPreviousData,
    queryFn:
      id === undefined
        ? skipToken
        : () => requireFetchResult(fetchOptionalSteps(locale)),
    queryKey: [...OPTIONAL_STEPS, id, locale, user?.updatedAt],
  })

  useEffect(() => {
    if (id === undefined) return undefined
    const watched = [
      listAccountsOptions(authClient, String(id)).queryKey,
      listPasskeysOptions(authClient, String(id)).queryKey,
    ].map((key) => hashKey(key))
    return queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'success' &&
        watched.includes(event.query.queryHash)
      ) {
        void queryClient.invalidateQueries({ queryKey: OPTIONAL_STEPS })
      }
    })
  }, [id, queryClient])

  return { steps: id === undefined ? undefined : data }
}

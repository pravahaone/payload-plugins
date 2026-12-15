'use client'

import { listAccountsOptions } from '@better-auth-ui/core'
import { listPasskeysOptions } from '@better-auth-ui/core/plugins/passkey'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'

import { authClient } from '@pravahaone/payload-profile/auth/client'
import type {
  PendingEmailLink,
  UserDocument,
  UserEmailRow,
} from '@pravahaone/payload-profile/types'
import type { Outcome } from '@pravahaone/shared'

import { fetchDeletionImpact } from '../../api/deletion'
import { fetchUserDocuments } from '../../api/documents'
import {
  cancelAddEmail,
  confirmAddEmail,
  fetchPendingEmails,
  fetchAddEmailPreview,
  removeEmail,
  requestAddEmail,
  revertEmail,
} from '../../api/emails'
import { CURRENT_USER_KEY, useCurrentUser } from './fetch-current-user'

type UserId = number | string

const PENDING_LINKS = ['/pending-email-links'] as const
const pendingKey = (userId: UserId) => [...PENDING_LINKS, userId] as const

/**
 * Invalidates the queries that hold the account's addresses: the user's
 * document and the links waiting.
 */
const invalidateAddressQueries = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: CURRENT_USER_KEY }),
    queryClient.invalidateQueries({ queryKey: PENDING_LINKS }),
  ])

/**
 * Returns the files staff keep for the member; nothing asked while there is no
 * member.
 */
export const useDocuments = (
  userId: undefined | UserId,
): UseQueryResult<null | UserDocument[]> =>
  useQuery({
    queryFn:
      userId === undefined ? skipToken : () => fetchUserDocuments(userId),
    queryKey: ['/user-documents', userId],
  })

/** Returns what closing the member's account would take with it. */
export const useDeletionImpact = (userId: UserId) =>
  useQuery({
    queryFn: fetchDeletionImpact,
    queryKey: ['/users/account-deletion-impact', userId],
  })

/**
 * Returns the member's linked providers and passkeys, read under
 * better-auth-ui's own keys and fetchers, so the security cards share the reads
 * and their changes read them again; nothing asked while there is no member.
 */
export const useSignInMethods = (userId: undefined | UserId) => {
  const id = userId === undefined ? undefined : String(userId)
  const accounts = useQuery(listAccountsOptions(authClient, id))
  const passkeys = useQuery(listPasskeysOptions(authClient, id))
  return { accounts: accounts.data, passkeys: passkeys.data }
}

/**
 * Returns the account's addresses: the verified ones, the primary first, from
 * the signed-in user's document (`null` until it is read), and the ones waiting
 * for their link. `refresh()` reads both again, after a change made elsewhere.
 */
export const useEmails = (
  userId: UserId,
): {
  emails: null | UserEmailRow[]
  pending: PendingEmailLink[]
  refresh: () => Promise<[void, void]>
} => {
  const queryClient = useQueryClient()
  const { user } = useCurrentUser()
  const { data: pending } = useQuery({
    queryFn: () => fetchPendingEmails(userId),
    queryKey: pendingKey(userId),
  })
  return {
    emails: user
      ? [...((user as { emails?: null | UserEmailRow[] }).emails ?? [])].sort(
          (a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)),
        )
      : null,
    pending: pending ?? [],
    refresh: () => invalidateAddressQueries(queryClient),
  }
}

/**
 * Returns what a mailed link to add an address would do, read for its page to
 * show before anyone confirms; nothing asked without a token.
 */
export const useAddEmailPreview = (token: null | string) =>
  useQuery({
    queryFn: token ? () => fetchAddEmailPreview(token) : skipToken,
    queryKey: ['/users/preview-add-email', token],
  })

/**
 * Redeems a mailed link that adds an address, or that undoes an address
 * change, by its token; once the server has carried it out the account's
 * addresses are read again, so the account page the link leads back to
 * shows the change. A token is spent by its first use.
 */
export const useEmailLink = (kind: 'add' | 'revert') => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (
      token: string,
    ): Promise<
      Outcome<{ alreadyAdded?: boolean; alreadyReverted?: boolean }>
    > => (kind === 'add' ? confirmAddEmail(token) : revertEmail(token)),
    onSuccess: async (outcome) => {
      if (outcome.ok) await invalidateAddressQueries(queryClient)
    },
  })
}

/**
 * One change to one of the account's addresses: cancel a pending one, remove
 * one, or resend its link. Promoting one is `promoteEmail`, which takes the
 * password.
 */
export type EmailChange = {
  address: string
  change: 'cancel' | 'remove' | 'resend'
}

const EMAIL_CHANGES = {
  cancel: cancelAddEmail,
  remove: removeEmail,
  resend: requestAddEmail,
} satisfies Record<
  EmailChange['change'],
  (address: string) => Promise<Outcome<unknown>>
>

/**
 * Makes one change to an address, and once the server has carried it out
 * reads again what it changed: the signed-in user's document holds the
 * verified addresses, the pending links the rest.
 */
export const useEmailChange = (userId: UserId) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ address, change }: EmailChange) =>
      EMAIL_CHANGES[change](address),
    onSuccess: async (outcome, { change }) => {
      if (!outcome.ok) return
      // A removal may have disconnected the provider the address came by.
      if (change === 'remove') {
        void queryClient.invalidateQueries({
          queryKey: listAccountsOptions(authClient, String(userId)).queryKey,
        })
      }
      await queryClient.invalidateQueries({
        queryKey: change === 'remove' ? CURRENT_USER_KEY : pendingKey(userId),
      })
    },
  })
}

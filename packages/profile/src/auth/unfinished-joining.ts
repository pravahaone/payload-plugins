import type { BasePayload } from 'payload'

import type { User } from '../types'
import { getConfiguredSocialProviders } from './better-auth.config'
import { getAuth } from './instance'

const PROVIDERS = ['apple', 'google'] as const

type Provider = (typeof PROVIDERS)[number]

/** What the finish step shows of the account that is finishing. */
export type UnfinishedJoining = {
  /** The providers the app has on other than the one in use. */
  otherProviders: Provider[]
  /** Whether the member keeps the account's address private with Apple. */
  privateAddress: boolean
  /** The provider that made the account. */
  provider?: Provider
}

/**
 * Returns what the finish step shows where the request's session is an
 * account a provider made and its owner has not accepted the terms, else
 * null. The one read a page needs: Payload sees no user for such a session,
 * so a layout asks this to send it to the finish step.
 */
export const getUnfinishedJoining = async (
  payload: BasePayload,
  headers: Headers,
): Promise<null | UnfinishedJoining> => {
  const session = await getAuth(payload).api.getSession({ headers })
  const user = session?.user as
    | undefined
    | { email?: string; id: string; joinUnfinished?: boolean | null }
  if (!user?.joinUnfinished) return null

  const [accounts, account] = await Promise.all([
    payload.find({
      collection: 'accounts',
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      select: { providerId: true },
      where: { user: { equals: user.id } },
    }),
    payload.findByID({
      id: user.id,
      collection: 'users',
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      select: { email: true, emails: true },
    }) as Promise<null | Pick<User, 'email' | 'emails'>>,
  ])
  const provider = PROVIDERS.find((id) =>
    accounts.docs.some((row) => row.providerId === id),
  )
  return {
    otherProviders: getConfiguredSocialProviders(payload.config).filter(
      (id) => id !== provider,
    ),
    privateAddress: Boolean(
      account?.emails?.find((row) => row.address === account.email)
        ?.isPrivateRelay,
    ),
    provider,
  }
}

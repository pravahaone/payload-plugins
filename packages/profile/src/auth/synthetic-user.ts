import { randomBytes, randomUUID } from 'node:crypto'
import type { BetterAuthPlugin } from 'better-auth'
import { createAuthMiddleware, isAPIError } from 'better-auth/api'

import type { BasePayload } from 'payload'

import { buildTermsAcceptance } from './build-terms-acceptance'
import type { AuthDeps } from './database-hooks'
import { getSignupDefaultTimezone } from './default-timezone'
import { getSignUpNameFallback } from './sign-up-name'

type SyntheticUserParams = {
  additionalFields: Record<string, unknown>
  coreFields: Record<string, unknown>
  id: string
}

/** Returns a uuid v7: the time in milliseconds, then random bits. */
const uuidv7 = (): string => {
  const bytes = randomBytes(16)
  bytes.writeUIntBE(Date.now(), 0, 6)
  bytes[6] = (bytes[6]! & 0x0f) | 0x70
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * Returns an id of the kind the database adapter makes: a uuid v7 or v4
 * for a SQL adapter's `idType`, else an ObjectId's 24 hex characters.
 */
const makeId = (payload: BasePayload): string => {
  const { idType } = payload.db as { idType?: string }
  if (idType === 'uuidv7') return uuidv7()
  if (idType === 'uuid') return randomUUID()
  const seconds = Math.floor(Date.now() / 1000)
    .toString(16)
    .padStart(8, '0')
  return seconds + randomBytes(8).toString('hex')
}

/** Returns the static `defaultValue` of each top-level field of `users`. */
const getUserDefaults = (payload: BasePayload): Record<string, unknown> => {
  const defaults: Record<string, unknown> = {}
  for (const field of payload.collections.users?.config.flattenedFields ?? []) {
    if (!('defaultValue' in field)) continue
    if (typeof field.defaultValue === 'function') continue
    defaults[field.name] = field.defaultValue
  }
  return defaults
}

/**
 * Builds Better Auth's `customSyntheticUser`: the user a sign-up with an
 * address that has an account answers with, shaped as a new account is,
 * with the database's kind of id, the fields' defaults, and what the user
 * create hook sets without the request (the name fallback, the default
 * zone). The terms stamp needs the request and is added by
 * {@link syntheticTermsPlugin}.
 */
export const buildSyntheticUser =
  ({ getPayload, options }: Pick<AuthDeps, 'getPayload' | 'options'>) =>
  ({ additionalFields, coreFields }: SyntheticUserParams) => {
    const payload = getPayload()
    const name = getSignUpNameFallback(coreFields)
    const timezone = getSignupDefaultTimezone(options)
    return {
      ...getUserDefaults(payload),
      ...coreFields,
      ...(name ? { name } : {}),
      ...(timezone ? { timezone } : {}),
      ...additionalFields,
      id: makeId(payload),
    }
  }

/**
 * Returns a Better Auth plugin that gives the made-up user of a sign-up the
 * terms stamp a new account gets: a sign-up whose user has none, while the
 * site has published terms, answered with a user that no create hook saw.
 */
export const syntheticTermsPlugin = ({
  currentTermsVersion,
  getPayload,
}: Pick<AuthDeps, 'currentTermsVersion' | 'getPayload'>): BetterAuthPlugin => ({
  id: 'pravaha-synthetic-terms',
  hooks: {
    after: [
      {
        matcher: (ctx) => ctx.path === '/sign-up/email',
        handler: createAuthMiddleware(async (ctx) => {
          const returned = ctx.context.returned as
            | undefined
            | { user?: Record<string, unknown> }
          const user = returned?.user
          if (!user || isAPIError(returned) || user.termsAcceptedAt) return
          const payload = getPayload()
          const terms = await currentTermsVersion(payload)
          if (!terms) return
          return ctx.json({
            ...returned,
            user: {
              ...user,
              ...buildTermsAcceptance(payload, terms, ctx.headers),
            },
          })
        }),
      },
    ],
  },
})

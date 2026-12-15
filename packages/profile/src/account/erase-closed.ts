import type { PayloadRequest, TaskConfig } from 'payload'

import {
  formatDateTime,
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'

import { sendAuthMessage } from '../auth/auth-mail'
import { resolveEmailLocale } from '../email/email-locale'
import { getProfileOptions } from '../options'
import type { User } from '../types'
import { getRecoveryEndTime } from './address-claim'
import { ErasureFailed, eraseAccount } from './erase-account'
import { isTombstoneAddress } from './tombstones'

const DAY_MS = 24 * 60 * 60 * 1000

/** The task that erases closed accounts whose recovery window has ended. */
const ERASE_CLOSED_ACCOUNTS_TASK = 'profileEraseClosedAccounts'

/**
 * Returns when the account was last warned of its erasure since it was closed,
 * if it was.
 */
const warnedAt = async (
  req: PayloadRequest,
  user: Pick<User, 'deletedAt' | 'id'>,
): Promise<null | number> => {
  const warning = await req.payload.findOne({
    collection: 'user-journal',
    depth: 0,
    overrideAccess: true,
    req,
    sort: '-createdAt',
    where: {
      and: [
        { user: { equals: user.id } },
        { event: { equals: 'erasure-warned' } },
        { createdAt: { greater_than: user.deletedAt } },
      ],
    },
  })
  return warning ? new Date(warning.createdAt).getTime() : null
}

/**
 * Emails a closed account that it will be erased, and when, and records that
 * it was told. Its address is the one it closed with, unless someone has since
 * claimed it.
 */
const warn = async (req: PayloadRequest, user: User, erasesAt: number) => {
  const { payload } = req
  const locale = resolveEmailLocale(payload, {
    preferred: user.preferredLocale,
  })
  const day = (at: number | string) =>
    formatDateTime(
      new Date(at).toISOString(),
      getFormattingLocale(locale, getSiteCountry(payload)),
      getReaderTimezone(payload, user),
      { dateStyle: 'long' },
    )
  await sendAuthMessage(payload, {
    email: user.email,
    kind: 'erasureWarning',
    locale,
    values: { closed: day(user.deletedAt!), until: day(erasesAt) },
  })
  await payload.create({
    collection: 'user-journal',
    data: { event: 'erasure-warned', user: user.id },
    depth: 0,
    overrideAccess: true,
    req,
  })
}

/**
 * Erases every closed account whose recovery window (`recovery.windowDays`) has
 * ended, where `recovery.eraseAfterWindow` is on (the default). Each is mailed
 * `recovery.warningDays` before, and is erased only once that many days have
 * passed since the mail, so an account closed long before the option was on is
 * warned first. An account with no address to mail, or an app with no warning
 * days, is erased when its window ends. A memorialized account is left alone.
 * Returns how many were warned and erased.
 */
export const eraseClosedAccounts = async (
  req: PayloadRequest,
  now: number = Date.now(),
): Promise<{ erased: number; warned: number }> => {
  const { payload } = req
  const { eraseAfterWindow, warningDays, windowDays } =
    getProfileOptions(payload).recovery
  const done = { erased: 0, warned: 0 }
  if (!eraseAfterWindow) return done

  const { docs } = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    trash: true,
    where: {
      and: [
        {
          deletedAt: {
            less_than_equal: new Date(
              now - Math.max(0, windowDays - warningDays) * DAY_MS,
            ).toISOString(),
          },
        },
        { erasedAt: { exists: false } },
        { memorializedAt: { exists: false } },
      ],
    },
  })

  for (const user of docs as unknown as User[]) {
    try {
      const erasesAt = getRecoveryEndTime(payload, user)
      const mailable = Boolean(user.email) && !isTombstoneAddress(user.email)
      const told = warningDays > 0 && mailable ? await warnedAt(req, user) : 0
      if (told === null) {
        await warn(req, user, Math.max(erasesAt, now + warningDays * DAY_MS))
        done.warned += 1
        continue
      }
      if (now < erasesAt || now < told + warningDays * DAY_MS) continue
      const result = await eraseAccount({ id: user.id, payload, req })
      if (result?.failed.length === 0) done.erased += 1
    } catch (error) {
      payload.logger.error({
        err: error instanceof ErasureFailed ? error.cause : error,
        msg: 'profile: failed to erase a closed account after its recovery window',
        userId: String(user.id),
      })
    }
  }
  return done
}

/** The scheduled job task that runs `eraseClosedAccounts` once a day. */
export const eraseClosedAccountsTask: TaskConfig<{
  input: Record<string, never>
  output: { erased: number; warned: number }
}> = {
  slug: ERASE_CLOSED_ACCOUNTS_TASK,
  inputSchema: [],
  outputSchema: [
    { name: 'erased', type: 'number' },
    { name: 'warned', type: 'number' },
  ],
  retries: 0,
  schedule: [{ cron: '0 40 3 * * *', queue: 'default' }],
  handler: async ({ req }) => ({ output: await eraseClosedAccounts(req) }),
}

import type { PayloadRequest } from 'payload'

import { lockRow, withTransaction } from '@pravahaone/shared/payload'

import {
  sendRegistrationEmail,
  type RegistrationEmailKind,
} from '../email/registration'
import { reservationOptions } from '../options'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'
import { getTransactionKv } from './get-transaction-kv'

/** How long a registration's guest is left alone after being sent it again. */
const ONE_A_DAY_MS = 24 * 60 * 60 * 1000

/** The message that tells a registration's guest where it stands, by its status. */
const KIND_OF: Partial<Record<Registration['status'], RegistrationEmailKind>> =
  {
    confirmed: 'confirmed',
    pending: 'pending',
    waitlisted: 'waitlisted',
  }

/**
 * Mails a registration's guest the registration they hold, ticket
 * included, at most once a day: what a visitor who names a registered
 * address is told instead of an answer that says so. The limit is kept by
 * the registration's id, never by the address. The key-value store offers
 * only a get and a set, so the limit is read and written under a lock on
 * the registration's row, in its transaction: requests made at once take
 * turns, and only the first mails. The mail is queued once that
 * transaction is committed, so a send started at once finds it. A
 * registration deleted meanwhile is mailed nothing.
 */
export const mailHeldRegistration = async (
  req: PayloadRequest,
  id: number | string,
): Promise<void> => {
  const { payload } = req
  const due = await withTransaction(req, async () => {
    const found = await lockRow(req, {
      collection: REGISTRATIONS_SLUG,
      id,
    }).then(
      () => true,
      (error: unknown) => {
        if ((error as { status?: number }).status === 404) return false
        throw error
      },
    )
    if (!found) return null
    const kv = getTransactionKv(req)
    const waitKey = `reservation:held-registration:${id}`
    const last = await kv.get<{ at: number }>(waitKey)
    if (last && Date.now() - last.at < ONE_A_DAY_MS) return null
    const registration = (await payload.findByID({
      collection: REGISTRATIONS_SLUG,
      depth: 1,
      disableErrors: true,
      id,
      overrideAccess: true,
      req,
    })) as null | Registration
    const kind = registration ? KIND_OF[registration.status] : undefined
    if (!registration || !kind) return null
    await kv.set(waitKey, { at: Date.now() })
    return { kind, registration }
  })
  if (!due) return
  await sendRegistrationEmail({
    ...due,
    links: reservationOptions(payload).links,
    payload,
    req,
  })
}

import type { PayloadRequest } from 'payload'

import {
  getTransactionKv,
  lockRow,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  sendRegistrationEmail,
  type RegistrationEmailKind,
} from '../email/registration'
import { getReservationOptions } from '../options'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

/** How long after an email of a held registration its guest gets no other. */
const DAY_MS = 24 * 60 * 60 * 1000

/** The email that tells a registration's guest its status, by the status. */
const KIND_OF: Partial<Record<Registration['status'], RegistrationEmailKind>> =
  {
    confirmed: 'confirmed',
    pending: 'pending',
    waitlisted: 'waitlisted',
  }

/**
 * Emails a registration's guest the registration they hold, with the ticket, at
 * most once a day: what a visitor who gives an already registered address gets
 * instead of an answer that says so. The limit is kept by registration id,
 * never by address. A registration deleted meanwhile is sent nothing.
 *
 * The key-value store has only get and set, so the limit is read and written
 * under a lock on the registration, in its transaction; of requests made at
 * once, only the first sends. The email is queued after that transaction
 * commits, so a send started at once finds it.
 */
export const sendHeldRegistrationEmail = async (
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
    if (last && Date.now() - last.at < DAY_MS) return null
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
    links: getReservationOptions(payload).links,
    payload,
    req,
  })
}

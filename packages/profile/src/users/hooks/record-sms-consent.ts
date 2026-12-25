import type { CollectionAfterChangeHook, PayloadRequest } from 'payload'

import type { PhoneRow } from '../../account/phones'
import type { User } from '../../types'

type Consent = NonNullable<PhoneRow['smsConsent']>

/** The consents the rows hold, by number. */
const getHeld = (rows: null | PhoneRow[] | undefined): Map<string, Consent> =>
  new Map(
    (rows ?? []).flatMap((row) =>
      row.smsConsent?.agreed === true
        ? [[row.number, row.smsConsent] as const]
        : [],
    ),
  )

/**
 * Returns the account's numbers as stored after the save. A save that asked
 * for some fields only (`select`) hands back a document that lacks the
 * numbers, or the consents in them, which is no sign that they are gone.
 */
const readPhones = async (
  req: PayloadRequest,
  id: User['id'],
): Promise<PhoneRow[]> => {
  const { phones } = await req.payload.findByID({
    collection: 'users',
    depth: 0,
    id,
    overrideAccess: true,
    req,
    select: { phones: true },
    trash: true,
  })
  return (phones as null | PhoneRow[] | undefined) ?? []
}

/**
 * Writes one journal entry for each consent to texts a save gives
 * (`sms-consent-given`) and for each it ends (`sms-consent-ended`), so the
 * record outlives a consent the row no longer holds. A consent is told apart
 * by its number and the time it was given: a row that moves, or is verified,
 * writes none. Neither does a merge, which carries a consent, nor the erasure
 * write. In the save's transaction, so an entry stands or falls with the save.
 */
export const recordSmsConsent: CollectionAfterChangeHook<User> = async ({
  data,
  doc,
  previousDoc,
  req,
  select,
}) => {
  if (req.context.mergingAccounts) return doc
  if ((data as { erasedAt?: unknown } | undefined)?.erasedAt) return doc

  const before = getHeld(previousDoc?.phones)
  const rows =
    !select && Array.isArray(doc.phones)
      ? doc.phones
      : await readPhones(req, doc.id)
  const after = getHeld(rows)
  const kept = new Set(rows.map((row) => row.number))
  const entries: {
    detail: string
    event: 'sms-consent-ended' | 'sms-consent-given'
  }[] = []

  for (const [number, consent] of before) {
    // Given again in the same save: the entry below says so.
    if (after.has(number)) continue
    const which = `consent to text messages at ${number} that was given on ${consent.agreedAt ?? 'an unknown date'}`
    entries.push({
      detail: kept.has(number)
        ? `Ended the ${which}.`
        : `The ${which} ended: the number was changed or removed.`,
      event: 'sms-consent-ended',
    })
  }
  for (const [number, consent] of after) {
    if (before.get(number)?.agreedAt === consent.agreedAt) continue
    entries.push({
      detail: `Agreed to receive text messages at ${number}, on a page in ${consent.locale ?? 'an unknown language'}, in these words: "${consent.words ?? ''}"`,
      event: 'sms-consent-given',
    })
  }

  for (const entry of entries) {
    await req.payload.create({
      collection: 'user-journal',
      data: { ...entry, user: doc.id },
      depth: 0,
      overrideAccess: true,
      req,
    })
  }
  return doc
}

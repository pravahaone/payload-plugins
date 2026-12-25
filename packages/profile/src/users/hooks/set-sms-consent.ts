import type { CollectionBeforeValidateHook } from 'payload'

import { normalizePhoneNumber, type PhoneRow } from '../../account/phones'
import { getProfileOptions } from '../../options'
import type { User } from '../../types'

type Consent = NonNullable<PhoneRow['smsConsent']>

const NONE: Consent = {
  agreed: false,
  agreedAt: null,
  locale: null,
  words: null,
}

/**
 * Writes each incoming `phones` row's `smsConsent` on the server, so that the
 * record says only what the member did. A consent is new when the member's
 * own save ticks the box on an app with `sms.consent`: it is stamped with the
 * server's time and the app's words in the language the page names, never
 * with a date or words from the request. An unticked box clears it, also
 * once the app asks for none any more. Any other write keeps the stored
 * record while the row's number is the same, and a changed number starts
 * with none: a consent is for one number. Where the old number had one, a
 * tick sent with the changed row is not taken either; a page that asks again
 * sends the number as a new row, without `id`. A write by `updatePhoneRows`
 * passes as it is, since it sends rows it read from the store: so a merge
 * carries a number's consent to the account that survives.
 */
export const setSmsConsent: CollectionBeforeValidateHook<User> = ({
  data,
  originalDoc,
  req,
}) => {
  if (!data || !Array.isArray(data.phones)) return data
  if (req.context?.phoneVerificationWrite === true) return data

  const stored: PhoneRow[] = Array.isArray(originalDoc?.phones)
    ? originalDoc.phones
    : []
  const words = getProfileOptions(req.payload).sms.consent?.words
  const isOwnSave =
    originalDoc !== undefined &&
    req.user?.collection === 'users' &&
    String(req.user.id) === String(originalDoc.id)

  data.phones = data.phones.map((row) => {
    if (!row || typeof row !== 'object') return row

    const number =
      typeof row.number === 'string'
        ? normalizePhoneNumber(row.number, req.payload)
        : undefined
    // A client may leave the row's `id` out: the number names the row then.
    const before = stored.find((candidate) =>
      row.id ? candidate.id === row.id : candidate.number === number,
    )
    const held =
      before !== undefined && number !== undefined && number === before.number
        ? (before.smsConsent ?? NONE)
        : NONE
    const ticked = row.smsConsent?.agreed
    // The tick may be the old number's, sent back with the row it was read in.
    const mayBeEchoed =
      before?.smsConsent?.agreed === true && number !== before.number

    if (isOwnSave && !mayBeEchoed && ticked === false) {
      return { ...row, smsConsent: NONE }
    }
    if (!isOwnSave || !words || mayBeEchoed || ticked !== true) {
      return { ...row, smsConsent: held }
    }
    if (held.agreed) return { ...row, smsConsent: held }

    const locale = row.smsConsent?.locale
    return {
      ...row,
      smsConsent:
        typeof locale === 'string' && Object.hasOwn(words, locale)
          ? {
              agreed: true,
              agreedAt: new Date().toISOString(),
              locale,
              words: words[locale],
            }
          : NONE,
    }
  })

  return data
}

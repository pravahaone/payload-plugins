import type { CollectionBeforeValidateHook, PayloadRequest } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { canUpdateOtherUsers } from '../../access'
import { getMemberPolicy } from '../../account/get-member-policy'
import {
  getAgeStatus,
  formatBirthdate,
  parseBirthdate,
  validateBirthdateParts,
} from '../../lib/birthdate'
import type { User } from '../../types'

/**
 * Validates the birthdate, enforces `memberPolicy` and normalizes
 * it, on the plaintext before the field hook encrypts it. A
 * collection hook, since a field `validate` sees only what a PATCH sent and
 * this compares with `originalDoc`.
 */
export const validateBirthdate: CollectionBeforeValidateHook<User> = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data) return data

  // `null` removes the birthdate; an absent key leaves it alone.
  if (!('birthdate' in data)) return data

  const incoming = data.birthdate

  if (incoming === null || incoming === undefined || incoming === '') {
    return { ...data, birthdate: null }
  }

  const policy = getMemberPolicy(req.payload)

  // The API holds the switch, not only the page; staff may still correct
  // or clear what is stored.
  if (!policy.collectBirthdate && !corrects(req)) {
    throw createRefusalError(
      403,
      'profile.refusals.birthdateNotCollected',
      'This site does not collect birthdates.',
    )
  }

  const parts = parseBirthdate(String(incoming))

  // `parseBirthdate` reads the unrecognized as empty; a write refuses it.
  if (
    parts.birthYear === undefined &&
    parts.birthMonth === undefined &&
    parts.birthDay === undefined
  ) {
    throw createRefusalError(
      400,
      'profile.refusals.birthdateInvalid',
      'A birthday must look like 1985-03-15, --03-15 for a day and month with no year, or 1985 for a year alone.',
    )
  }

  const problem = validateBirthdateParts(parts)

  // Refused, never truncated to the parts that are valid.
  if (problem)
    throw createRefusalError(400, 'profile.refusals.birthdateInvalid', problem)

  // A member gives the full date; the birthdate helpers still read stored
  // partial dates, and staff may save one without inventing a year.
  if (!corrects(req)) {
    const hasDay = parts.birthDay !== null && parts.birthDay !== undefined
    const hasMonth = parts.birthMonth !== null && parts.birthMonth !== undefined
    const hasYear = parts.birthYear !== null && parts.birthYear !== undefined

    if ((hasDay || hasMonth || hasYear) && !(hasDay && hasMonth && hasYear)) {
      throw createRefusalError(
        400,
        'profile.refusals.birthdateFullNeeded',
        'A birthday must include the day, month and year. Enter the full date.',
      )
    }
  }

  // A member adds parts and never changes or removes a stored one.
  const existing = parseBirthdate(
    typeof originalDoc?.birthdate === 'string' ? originalDoc.birthdate : null,
  )

  if (!corrects(req)) {
    for (const key of ['birthYear', 'birthMonth', 'birthDay'] as const) {
      const was = existing[key]
      const now = parts[key]

      if (was === null || was === undefined) continue

      if (now === null || now === undefined) {
        throw createRefusalError(
          403,
          'profile.refusals.birthdateNotRemovable',
          'A birthday can be added to but not removed. Ask us to change it.',
        )
      }

      if (Number(was) !== Number(now)) {
        throw createRefusalError(
          403,
          'profile.refusals.birthdateNotChangeable',
          'A birthday can be added to but not changed once given. Ask us to correct it.',
        )
      }
    }
  }

  // Under the youngest age the app accepts, nothing is stored, whoever
  // writes it, and staff are told in the journal. The entry is written
  // outside the save's transaction, which the refusal rolls back.
  if (getAgeStatus(parts, policy.minimumAge) === 'minor') {
    if (originalDoc?.id !== undefined) {
      await req.payload.create({
        collection: 'user-journal',
        data: {
          detail:
            `A birthdate under the minimum age of ${policy.minimumAge} was ` +
            `given and refused; it was not stored.`,
          event: 'age-refused',
          user: originalDoc.id,
        },
        depth: 0,
        overrideAccess: true,
      })
    }
    throw createRefusalError(
      403,
      'profile.refusals.birthdateUnderMinimumAge',
      `This site accepts members aged ${policy.minimumAge} or older.`,
      { age: policy.minimumAge },
    )
  }

  // The canonical form, so `1985-3-15` and `1985-03-15` read back as one.
  return { ...data, birthdate: formatBirthdate(parts) }
}

/**
 * Returns whether the request's user may correct another person's record
 * (`profile.updateUsers`), and so is not held to a member's rules: someone
 * has to be able to correct a typo.
 */
const corrects = (req: PayloadRequest): boolean => canUpdateOtherUsers(req)

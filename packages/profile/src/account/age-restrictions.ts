import type { Payload } from 'payload'

import { getAgeStatus, parseBirthdate } from '../lib/birthdate'
import type { User } from '../types'
import { decryptBirthdate } from '../users/hooks/set-minor-restriction'
import { getMemberPolicy } from './get-member-policy'

/**
 * Clears `minorRestrictedAt` on every account whose birthdate is now at
 * `memberPolicy.ageOfMajority`, and journals it without the date. Nothing
 * stores when a restriction ends, since that would be the birthdate in clear;
 * the birthdate is read again each day instead. Returns how many it lifted; one
 * account failing is logged and leaves the others.
 */
export const liftAgeRestrictions = async (
  payload: Payload,
): Promise<number> => {
  const { ageOfMajority } = getMemberPolicy(payload)
  const { docs } = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    select: { birthdate: true },
    trash: true,
    where: {
      and: [
        { minorRestrictedAt: { exists: true } },
        { erasedAt: { exists: false } },
      ],
    },
  })
  let lifted = 0
  for (const user of docs as unknown as Pick<User, 'birthdate' | 'id'>[]) {
    const birthdate = parseBirthdate(decryptBirthdate(payload, user.birthdate))
    if (getAgeStatus(birthdate, ageOfMajority) !== 'adult') continue
    try {
      await payload.update({
        collection: 'users',
        data: { minorRestrictedAt: null },
        depth: 0,
        id: user.id,
        overrideAccess: true,
        trash: true,
      })
      await payload.create({
        collection: 'user-journal',
        data: {
          detail: `Account reached the age threshold of ${ageOfMajority}. The restriction is lifted.`,
          event: 'age-restriction-lifted',
          user: user.id,
        },
        depth: 0,
        overrideAccess: true,
      })
      lifted += 1
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'profile: failed to lift an age restriction',
        userId: String(user.id),
      })
    }
  }
  return lifted
}

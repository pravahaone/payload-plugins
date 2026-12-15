import type { CollectionBeforeChangeHook } from 'payload'

import {
  formatFullName as fullName,
  type NameParts,
} from '@pravahaone/payload-fields/name'

import { getSignUpNameFallback } from '../../auth/sign-up-name'
import {
  getHonorificPrefixOptions,
  getHonorificSuffixOptions,
} from '../../options'
import type { User } from '../../types'

/** Returns whether `name` is the one a sign-up with no name starts with. */
const isSignUpFallback = (name: string, email: unknown) =>
  name.toLowerCase() === getSignUpNameFallback({ email })?.toLowerCase()

/**
 * Keeps `name`, which Better Auth shows, built from the name parts
 * (`fields/name-group.ts`) until the person sets their own.
 *
 * A write that sends a new `name` keeps it. Otherwise `name` is built from the
 * parts only while the stored one is empty, is the sign-up fallback
 * (`getSignUpNameFallback`), or is what the stored parts make. A blank `name`
 * is never stored, and with neither a given nor a family name the stored one
 * stays, so a provider's name survives a sign-up's first write.
 */
export const setNameFromParts: CollectionBeforeChangeHook<User> = ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data) return data

  const stored = originalDoc?.name?.trim() ?? ''
  const sent = typeof data.name === 'string' ? data.name.trim() : ''
  // On create, `name` may be the fallback Better Auth's create hook put
  // there; a profile form or the admin panel may send the stored name back.
  if (
    sent &&
    sent !== stored &&
    !(operation === 'create' && isSignUpFallback(sent, data.email))
  ) {
    return { ...data, name: sent }
  }

  // Honorifics are codes, given their English label, as `name` is one value
  // for every locale.
  const compose = (parts: NameParts) =>
    fullName(
      parts,
      getHonorificPrefixOptions(req.payload),
      getHonorificSuffixOptions(req.payload),
    )
  // Each part reads through to the stored document, as a PATCH sends only
  // what changed, and with `in`, not `??`, which cannot tell cleared from
  // unsent: erasure sends `givenName: null`, and `??` would compose the
  // erased name back over its replacement.
  const part = (key: keyof NameParts) =>
    key in data ? data[key] : originalDoc?.[key]
  const composed = compose({
    additionalName: part('additionalName'),
    familyName: part('familyName'),
    givenName: part('givenName'),
    honorificPrefix: part('honorificPrefix'),
    honorificSuffix: part('honorificSuffix'),
  })
  const followsParts =
    !stored ||
    isSignUpFallback(stored, originalDoc?.email) ||
    stored === compose(originalDoc ?? {})
  // A title or middle name alone is not a name to compose from.
  if (composed && followsParts) return { ...data, name: composed }

  return originalDoc && data.name !== undefined && !sent
    ? { ...data, name: originalDoc.name }
    : data
}

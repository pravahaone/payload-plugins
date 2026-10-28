import type { CollectionBeforeChangeHook } from 'payload'

import {
  composeName as fullName,
  type NameParts,
} from '@pravahaone/payload-fields/name'

import { honorificPrefixOptionsOf } from '../../options'
import type { User } from '../../types'

/**
 * Keeps `name`, which Better Auth and the account page show, in step with
 * the name parts (`fields/name-group.ts`). It never empties `name`, which is
 * NOT NULL and a person's own label, and leaves it alone with neither a given
 * nor a family name, so a provider's name survives a sign-up's first write.
 */
export const composeName: CollectionBeforeChangeHook<User> = ({
  data,
  originalDoc,
  req,
}) => {
  if (!data) return data

  // Each part reads through to the stored document, as a PATCH sends only
  // what changed, and with `in`, not `??`, which cannot tell cleared from
  // unsent: erasure sends `givenName: null`, and `??` would compose the
  // erased name back over its replacement. Honorifics are codes, given their
  // English label, as `name` is one value for every locale.
  const part = (key: keyof NameParts) =>
    key in data ? data[key] : originalDoc?.[key]
  const composed = fullName(
    {
      additionalName: part('additionalName'),
      familyName: part('familyName'),
      givenName: part('givenName'),
      honorificPrefix: part('honorificPrefix'),
      honorificSuffix: part('honorificSuffix'),
    },
    honorificPrefixOptionsOf(req.payload),
  )
  // A title or middle name alone is not a name to compose from.
  if (!composed) return data

  return { ...data, name: composed }
}

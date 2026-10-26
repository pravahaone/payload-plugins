import { getTranslation } from '@payloadcms/translations'
import { APIError, type CollectionBeforeDeleteHook } from 'payload'

import { LOCATIONS_SLUG } from '../slugs'

/**
 * A location is not deleted from under the records that cannot stand
 * without it. Every collection with a required relationship to locations,
 * whichever module adds it (activities, donations, rooms), is counted, and
 * the refusal names each with how many; the database would otherwise
 * refuse the delete with an error of its own. A reference that may be
 * empty is emptied by the delete as before.
 */
export const refuseWhileRequired: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const inTheWay: string[] = []
  for (const { config } of Object.values(req.payload.collections)) {
    for (const field of config.flattenedFields) {
      if (
        field.type !== 'relationship' ||
        field.relationTo !== LOCATIONS_SLUG ||
        !field.required ||
        field.hasMany
      )
        continue
      const { totalDocs } = await req.payload.count({
        collection: config.slug,
        overrideAccess: true,
        req,
        where: { [field.name]: { equals: id } },
      })
      if (totalDocs > 0) {
        inTheWay.push(
          `${getTranslation(config.labels.plural, req.i18n)} (${totalDocs})`,
        )
      }
    }
  }
  if (inTheWay.length > 0) {
    throw new APIError(
      req.t(
        'location:deleteRefused' as never,
        { dependents: inTheWay.join(', ') } as never,
      ),
      409,
    )
  }
}

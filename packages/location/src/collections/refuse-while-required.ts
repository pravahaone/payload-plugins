import { getTranslation } from '@payloadcms/translations'
import { APIError, type CollectionBeforeDeleteHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import { LOCATIONS_SLUG } from '../slugs'

/**
 * A location is not deleted from under the records that cannot stand
 * without it. Every collection with a required relationship to locations,
 * whichever module adds it (activities, donations, rooms), is counted, and
 * the refusal names each with how many; and so is every global's list
 * whose rows each name a location. The database would otherwise refuse
 * the delete with an error of its own. A reference that may be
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
  // A global's list of rows that each name a location (a PayPal link per
  // location, which another module adds to the payment instructions).
  for (const global of req.payload.config.globals ?? []) {
    for (const list of global.flattenedFields) {
      if (list.type !== 'array') continue
      const naming = list.flattenedFields.filter(
        (field) =>
          field.type === 'relationship' &&
          field.relationTo === LOCATIONS_SLUG &&
          field.required &&
          !field.hasMany,
      )
      if (naming.length === 0) continue
      const data = (await req.payload.findGlobal({
        depth: 0,
        overrideAccess: true,
        req,
        slug: global.slug,
      })) as unknown as Record<string, unknown>
      const rows = (
        Array.isArray(data[list.name]) ? data[list.name] : []
      ) as Record<string, unknown>[]
      const count = rows.filter((row) =>
        naming.some((field) => String(idOf(row[field.name])) === String(id)),
      ).length
      if (count > 0) {
        inTheWay.push(
          `${getTranslation(global.label, req.i18n)}: ${getTranslation(list.labels?.plural ?? list.name, req.i18n)} (${count})`,
        )
      }
    }
  }
  if (inTheWay.length > 0) {
    // server-string: staff deleting a location in the panel, worded there by req.t
    throw new APIError(
      req.t(
        'location:deleteRefused' as never,
        { dependents: inTheWay.join(', ') } as never,
      ),
      409,
    )
  }
}

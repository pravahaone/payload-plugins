import { getTranslation } from '@payloadcms/translations'
import {
  APIError,
  type CollectionBeforeDeleteHook,
  type FlattenedField,
  type PayloadRequest,
  type SanitizedCollectionConfig,
  type SanitizedConfig,
  type Where,
} from 'payload'

import { getId } from '@pravahaone/shared'

import { LOCATIONS_SLUG } from '../slugs'

/**
 * Returns the paths of every required, single location relationship in
 * `fields`, inside arrays, named groups, tabs and blocks too: a stock row in
 * a product's list names its location as `inventoryByLocation.location`, a
 * page's header block as `layout.location`. Each path once.
 */
const requiredLocationPaths = (
  fields: readonly FlattenedField[],
  blocks: SanitizedConfig['blocks'],
  prefix = '',
): string[] => [
  ...new Set(
    fields.flatMap((field): string[] => {
      if (
        field.type === 'relationship' &&
        field.relationTo === LOCATIONS_SLUG &&
        field.required &&
        !field.hasMany
      )
        return [`${prefix}${field.name}`]
      if (
        field.type === 'array' ||
        field.type === 'group' ||
        field.type === 'tab'
      )
        return requiredLocationPaths(
          field.flattenedFields,
          blocks,
          `${prefix}${field.name}.`,
        )
      if (field.type === 'blocks') {
        // A block given by its slug is the config's own.
        return field.blocks.flatMap((block) => {
          const found =
            typeof block === 'string'
              ? blocks?.find(({ slug }) => slug === block)
              : block
          return found
            ? requiredLocationPaths(
                found.flattenedFields,
                blocks,
                `${prefix}${field.name}.`,
              )
            : []
        })
      }
      return []
    }),
  ),
]

/**
 * Returns how many documents of `config` name the location `id` at `path`. With
 * drafts, an unpublished draft lives only in the versions table, so the
 * newest version of each document counts too, and a document whose
 * published record and newest draft both name it counts once.
 */
const documentsNaming = async (
  req: PayloadRequest,
  config: SanitizedCollectionConfig,
  path: string,
  id: number | string,
): Promise<number> => {
  const where: Where = { [path]: { equals: id } }
  const drafts = new Set<string>()
  if (config.versions?.drafts) {
    const { docs } = await req.payload.findVersions({
      collection: config.slug,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      select: { parent: true },
      where: {
        and: [
          { latest: { equals: true } },
          { [`version.${path}`]: { equals: id } },
        ],
      },
    })
    for (const { parent } of docs) drafts.add(String(getId(parent)))
  }
  const { totalDocs } = await req.payload.count({
    collection: config.slug,
    overrideAccess: true,
    req,
    where:
      drafts.size > 0
        ? { and: [where, { id: { not_in: [...drafts] } }] }
        : where,
  })
  return totalDocs + drafts.size
}

/**
 * Refuses to delete a location that a required, single relationship still
 * names, in any collection or in a global's list whose rows each name a
 * location; the refusal names each with how many. The database would not
 * refuse: its foreign key empties the reference, which leaves a document
 * that can no longer be saved. An optional reference is emptied by the
 * delete.
 */
export const assertNoRequiredReferences: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const inTheWay: string[] = []
  for (const { config } of Object.values(req.payload.collections)) {
    for (const path of requiredLocationPaths(
      config.flattenedFields,
      req.payload.config.blocks,
    )) {
      const totalDocs = await documentsNaming(req, config, path, id)
      if (totalDocs > 0) {
        inTheWay.push(
          `${getTranslation(config.labels.plural, req.i18n)} (${totalDocs})`,
        )
      }
    }
  }
  // A global's list whose rows each name a location, such as a link per
  // location.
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
      // With drafts, the newest draft is read as well as the published
      // record, one after the other in the request's transaction, and a row
      // in both counts once.
      const rows = new Set<string>()
      for (const draft of global.versions?.drafts ? [false, true] : [false]) {
        const data = (await req.payload.findGlobal({
          depth: 0,
          draft,
          overrideAccess: true,
          req,
          slug: global.slug,
        })) as unknown as Record<string, unknown>
        for (const row of (Array.isArray(data[list.name])
          ? data[list.name]
          : []) as Record<string, unknown>[]) {
          if (
            naming.some(
              (field) => String(getId(row[field.name])) === String(id),
            )
          )
            rows.add(String(row.id))
        }
      }
      const count = rows.size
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

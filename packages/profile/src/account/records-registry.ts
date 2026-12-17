import type {
  CollectionSlug,
  FlattenedField,
  Payload,
  PayloadRequest,
  RelationshipField,
  SanitizedCollectionConfig,
  SanitizedConfig,
} from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { getProfileOptions } from '../options'

/**
 * Returns whether a field is a relationship to `users` that is a record about
 * the person. A field that is not, such as a stamp of who acted, opts out
 * with `custom: { excludeFromRecordsRegistry: true }`. Throws on a
 * relationship that may point at `users` among other collections: its values
 * are `{ relationTo, value }`, which `reassignRecords` does not write.
 */
const isRecordRelationshipField = (
  collection: string,
  path: string,
  field: RelationshipField,
): boolean => {
  if (
    (field.custom as { excludeFromRecordsRegistry?: boolean } | undefined)
      ?.excludeFromRecordsRegistry
  ) {
    return false
  }
  if (Array.isArray(field.relationTo)) {
    if (field.relationTo.includes('users')) {
      throw new Error(
        `${collection}.${path} may point at users among other collections; the records registry repoints a relationship to users alone. Point it at users only, or mark it custom.excludeFromRecordsRegistry.`,
      )
    }
    return false
  }
  return field.relationTo === 'users'
}

/**
 * Returns every relationship field under Payload's flattened fields, by its
 * path as a query names it: a named group, array, tab or block adds its name. A
 * block a field names by its slug is the config's (`blocks`), as Payload's
 * `getFieldByPath` reads it.
 */
const relationshipPaths = (
  fields: readonly FlattenedField[],
  blocks: SanitizedConfig['blocks'],
  prefix = '',
): { field: RelationshipField; path: string }[] =>
  fields.flatMap((field) => {
    if (field.type === 'relationship') {
      return [{ field, path: `${prefix}${field.name}` }]
    }
    if (field.type === 'blocks') {
      return field.blocks.flatMap((block) => {
        const found =
          typeof block === 'string'
            ? blocks?.find(({ slug }) => slug === block)
            : block
        return found
          ? relationshipPaths(
              found.flattenedFields,
              blocks,
              `${prefix}${field.name}.`,
            )
          : []
      })
    }
    return 'flattenedFields' in field
      ? relationshipPaths(
          field.flattenedFields,
          blocks,
          `${prefix}${field.name}.`,
        )
      : []
  })

/**
 * Returns whether a field is the collection's authorship stamp, `createdBy` or
 * `updatedBy` with authorship on: who wrote a document, not a record the person
 * holds.
 */
const isAuthorshipField = (
  collection: SanitizedCollectionConfig,
  field: RelationshipField,
): boolean =>
  (field.name === 'createdBy' || field.name === 'updatedBy') &&
  collection.authorship[field.name]

/**
 * Returns whether a collection is one of Payload's own `payload-*` collections,
 * which hold Payload's state, not records; `payload.count()` throws on their
 * relationship to every auth collection when filtered by a plain id.
 */
const isPayloadInternalCollection = (slug: string): boolean =>
  slug.startsWith('payload-')

/**
 * A plugin's own reader of the records a field holds about a person, for
 * their data export: a record they may see only in part, kept on someone
 * else's document, which their own access leaves out
 * (`custom: { exportWith }`). It answers the documents as the person may
 * see them.
 */
export type ExportReader = (args: {
  req: PayloadRequest
  userId: number | string
}) => Promise<unknown[]>

/**
 * A field that points at a person: its collection, its path, and whether it
 * holds several.
 */
export type RecordField = {
  collection: string
  /**
   * The plugin's reader that puts these records in the member's data export,
   * in place of their access (`custom: { exportWith }`).
   */
  exportWith?: ExportReader
  field: string
  hasMany?: true
  /**
   * Whether the records go whole into the member's data export, past their
   * access, as a consent record does
   * (`custom: { includeWholeInExport: true }`).
   */
  whole?: true
}

/**
 * Returns every {collection, field} pair that points at a profile: what moves
 * with a person when profiles are merged or records reassigned. All of it, the
 * audit trail and the sign-in factor included, or those would be orphaned.
 * Authorship stamps are not among them: who wrote a page is not something the
 * person holds.
 */
export const getUserRecordFields = (payload: Payload): RecordField[] =>
  payload.config.collections
    .filter((collection) => !isPayloadInternalCollection(collection.slug))
    .flatMap((collection) =>
      relationshipPaths(collection.flattenedFields, payload.config.blocks)
        .filter(
          ({ field, path }) =>
            path !== field.name || !isAuthorshipField(collection, field),
        )
        .filter(({ field, path }) =>
          isRecordRelationshipField(collection.slug, path, field),
        )
        .map(({ field, path }) => ({
          collection: collection.slug,
          field: path,
          ...(field.hasMany ? { hasMany: true } : {}),
          ...((field.custom as { includeWholeInExport?: boolean } | undefined)
            ?.includeWholeInExport
            ? { whole: true }
            : {}),
          ...(typeof (field.custom as { exportWith?: unknown } | undefined)
            ?.exportWith === 'function'
            ? {
                exportWith: (field.custom as { exportWith: ExportReader })
                  .exportWith,
              }
            : {}),
        })),
    )

/**
 * Returns the authorship stamps that are records of the person who wrote the
 * document, marked `custom: { includeInRecordsRegistry: true }` where they are
 * defined: a form submission a signed-in member sent. A stamp may point at any
 * auth collection, so its path names the id inside it. Left out of
 * `getUserRecordFields`, whose repointing writes a plain id; a merge leaves
 * them, and erasure deletes them.
 */
export const getAuthorshipRecordFields = (payload: Payload): RecordField[] =>
  payload.config.collections.flatMap((collection) =>
    collection.flattenedFields
      .filter(
        (field) =>
          field.type === 'relationship' &&
          isAuthorshipField(collection, field) &&
          (field.custom as { includeInRecordsRegistry?: boolean } | undefined)
            ?.includeInRecordsRegistry,
      )
      .map((field) => ({
        collection: collection.slug,
        field: `${field.name}.value`,
      })),
  )

/**
 * Returns the pairs a person holds: `getUserRecordFields` less the incidental
 * ones (`incidentalRecords`), such as the journal every closure writes to.
 */
export const getHeldRecordFields = (payload: Payload): RecordField[] => {
  const incidental = new Set(getProfileOptions(payload).incidentalRecords)
  return getUserRecordFields(payload).filter(
    ({ collection, field }) => !incidental.has(`${collection}.${field}`),
  )
}

/**
 * Returns whether any held field, on any collection, points at this profile.
 * A closed profile's added address (`users.emails`) is released
 * automatically only when this is false, so nothing is lost.
 */
export const hasAnyProfileRecords = async (
  payload: Payload,
  userId: number | string,
): Promise<boolean> => {
  for (const { collection, field } of getHeldRecordFields(payload)) {
    const { totalDocs } = await payload.count({
      collection: collection as CollectionSlug,
      where: { [field]: { equals: userId } },
      overrideAccess: true,
    })

    if (totalDocs > 0) return true
  }

  return false
}

/** How many records of one kind hang on a profile. */
type ProfileRecordCount = {
  collection: string
  count: number
  field: string
  label?: string
}

/**
 * Returns how many records of each held kind point at a profile, every field
 * scanned and zero counts left out. `label` is the plural message key the app
 * gave (`recordLabels`); an unlabeled collection has none.
 */
export const countProfileRecords = async (
  payload: Payload,
  userId: number | string,
): Promise<ProfileRecordCount[]> => {
  const counts: ProfileRecordCount[] = []
  const labels = getProfileOptions(payload).recordLabels

  for (const { collection, field } of getHeldRecordFields(payload)) {
    const { totalDocs } = await payload.count({
      collection: collection as CollectionSlug,
      where: { [field]: { equals: userId } },
      overrideAccess: true,
    })

    if (totalDocs > 0) {
      const label = labels[`${collection}.${field}`]
      counts.push({
        collection,
        count: totalDocs,
        field,
        ...(label ? { label } : {}),
      })
    }
  }

  return counts
}

/**
 * Returns whether two references name the same id, a number and its string
 * alike.
 */
const sameId = (a: unknown, b: unknown): boolean =>
  (typeof a === 'number' ? String(a) : a) ===
  (typeof b === 'number' ? String(b) : b)

/**
 * Returns the value at `path` with every reference to `from` made a reference
 * to `to`, arrays included.
 */
const repointed = (
  value: unknown,
  path: readonly string[],
  from: string,
  to: number | string,
): unknown => {
  if (Array.isArray(value)) {
    const items = value.map((item) => repointed(item, path, from, to))
    if (path.length > 0) return items
    // A list of references that held both people holds the survivor once.
    return items.filter(
      (item, index) =>
        typeof item === 'object' ||
        items.findIndex((other) => sameId(other, item)) === index,
    )
  }
  if (path.length === 0) {
    return String(value) === from ? to : value
  }
  if (!value || typeof value !== 'object') return value
  const [head, ...rest] = path as [string, ...string[]]
  const record = value as Record<string, unknown>
  return head in record
    ? { ...record, [head]: repointed(record[head], rest, from, to) }
    : record
}

/**
 * Points `field` at `to` in a collection with drafts, on each live row and
 * each newest version that names `from`, and returns how many documents
 * changed. Both are written whole through the database adapter, each from
 * its own stored content in every language, since a row written in part
 * loses the languages beside it: an update through the API starts from the
 * newest version, so it would put a waiting draft on the live page, or save
 * the published text over the draft. No hook runs and no version is added.
 */
const reassignDraftedRecords = async (
  payload: Payload,
  collection: CollectionSlug,
  field: string,
  from: number | string,
  to: number | string,
  req?: PayloadRequest,
): Promise<number> => {
  const [top, ...rest] = field.split('.') as [string, ...string[]]
  const changed = new Set<string>()
  const { docs: live } = await payload.db.find<Record<string, unknown>>({
    collection,
    pagination: false,
    req,
    where: { [field]: { equals: from } },
  })
  for (const doc of live) {
    await payload.db.updateOne({
      collection,
      data: { ...doc, [top]: repointed(doc[top], rest, String(from), to) },
      id: doc.id as number | string,
      req,
    })
    changed.add(String(doc.id))
  }
  const { docs: newest } = await payload.db.findVersions<
    Record<string, unknown>
  >({
    collection,
    pagination: false,
    req,
    where: {
      and: [
        { latest: { equals: true } },
        { [`version.${field}`]: { equals: from } },
      ],
    },
  })
  for (const row of newest) {
    await payload.db.updateVersion({
      collection,
      id: row.id,
      req,
      versionData: {
        ...row,
        version: {
          ...row.version,
          [top]: repointed(row.version[top], rest, String(from), to),
        },
      } as never,
    })
    changed.add(String(row.parent))
  }
  return changed.size
}

/**
 * Points every `field` of `collection` that names `from` at `to` instead, and
 * returns how many documents changed. A top-level field holding one person is
 * one update; a field inside a group, an array or a block, or one holding
 * several people, is rewritten document by document, since an update's data
 * names a top-level field whole and would put `to` in place of everyone else
 * beside `from`.
 */
export const reassignRecords = async (
  payload: Payload,
  { collection, field, hasMany }: RecordField,
  from: number | string,
  to: number | string,
  req?: PayloadRequest,
): Promise<number> => {
  if (
    payload.collections[collection as CollectionSlug]?.config.versions?.drafts
  ) {
    return reassignDraftedRecords(
      payload,
      collection as CollectionSlug,
      field,
      from,
      to,
      req,
    )
  }
  const where = { [field]: { equals: from } }
  const [top, ...rest] = field.split('.') as [string, ...string[]]
  if (rest.length === 0 && !hasMany) {
    // The registry's names are runtime strings, so the data is a plain record.
    const data: Record<string, unknown> = { [field]: to }
    const result = throwOnBulkErrors(
      await payload.update({
        collection: collection as CollectionSlug,
        data,
        overrideAccess: true,
        req,
        where,
      }),
    )
    return result.docs.length
  }
  const { docs } = await payload.find({
    collection: collection as CollectionSlug,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where,
  })
  for (const doc of docs as unknown as Record<string, unknown>[]) {
    const data: Record<string, unknown> = {
      [top]: repointed(doc[top], rest, String(from), to),
    }
    await payload.update({
      collection: collection as CollectionSlug,
      data,
      depth: 0,
      id: doc.id as number | string,
      overrideAccess: true,
      req,
    })
  }
  return docs.length
}

import type { CollectionSlug, PayloadRequest } from 'payload'

/**
 * Writes fields to a document's stored row and, where the collection keeps
 * versions, to its latest version, through the database adapter: no hooks,
 * no access check, no new version, and an editor's pending draft stays
 * pending. For a value copied from another document (a path, an `access`
 * value), where a Local API update would save a new version and could
 * publish or displace a pending draft. For fields that are not localized.
 *
 * The latest version is found as Payload finds it, the newest by
 * `updatedAt`, since the `latest` flag exists only with drafts. It is
 * updated by id: asked to update the versions a `where` matches, the
 * adapter inserts an empty one instead.
 */
export const updateWithoutHooks = async ({
  collection,
  data,
  id,
  req,
}: {
  collection: CollectionSlug
  data: Record<string, unknown>
  id: number | string
  req: PayloadRequest
}): Promise<void> => {
  const { payload } = req
  await payload.db.updateOne({ collection, data, id, req, returning: false })
  if (!payload.collections[collection]?.config.versions) return
  const { docs } = await payload.db.findVersions({
    collection,
    limit: 1,
    pagination: false,
    req,
    sort: '-updatedAt',
    where: { parent: { equals: id } },
  })
  const [latest] = docs
  if (!latest) return
  await payload.db.updateVersion({
    collection,
    id: latest.id,
    req,
    returning: false,
    versionData: { version: data },
  })
}

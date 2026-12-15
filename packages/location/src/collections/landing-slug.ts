import {
  ValidationError,
  type CollectionBeforeChangeHook,
  type CollectionSlug,
  type CollectionBeforeValidateHook,
  type TypeWithID,
} from 'payload'

import { getId } from '@pravahaone/shared'

import { LOCATION_SEGMENT } from '../lib/routes'
import { LOCATIONS_SLUG } from '../slugs'

/**
 * Refuses to save a page directly beneath the `/locations` page that names a
 * location unless its slug is the location's. Installed when `pages` is
 * `'tree'` and the pages collection is in `collections`: that page is the
 * location's landing page, and the vCard is served beneath it at
 * `/locations/<slug>/vcard`. A page further down, such as a history page
 * under a location's page, keeps a slug of its own.
 */
export const assertLandingSlugMatchesLocation: CollectionBeforeValidateHook<
  TypeWithID & { location?: unknown; parent?: unknown; slug?: null | string }
> = async ({ collection, data, originalDoc, req }) => {
  if (!data) return data
  const location = data.location ?? originalDoc?.location
  const parent = data.parent ?? originalDoc?.parent
  const locationId = getId(location)
  const parentId = getId(parent)
  if (!locationId || !parentId) return data

  const { payload } = req
  // The pages, whatever the app calls them: the hook is installed on them.
  const hub = (await payload.db.findOne({
    collection: collection.slug,
    req,
    where: { id: { equals: parentId } },
  })) as null | { path?: null | string }
  if (hub?.path !== LOCATION_SEGMENT) return data

  const record = (await payload.db.findOne({
    collection: LOCATIONS_SLUG,
    req,
    where: { id: { equals: locationId } },
  })) as null | { slug?: null | string }
  const slug = data.slug ?? originalDoc?.slug
  if (!record?.slug || slug === record.slug) return data

  throw new ValidationError(
    {
      collection: collection.slug,
      errors: [
        {
          message: `This page is the landing page of the location "${record.slug}", so its slug must be "${record.slug}": that is where the location's contact card is served. Give the page that slug, or take the location off it.`,
          path: 'slug',
        },
      ],
    },
    req.t,
  )
}

/**
 * Returns the hook that refuses to change the slug of a location whose
 * landing page in `pages` sits directly beneath the `/locations` page, since
 * the page would no longer match it and its next save would be refused.
 * Staff take the location off the page, change both slugs, and set it again.
 */
export const assertCanChangeLocationSlug =
  (
    pages: string,
  ): CollectionBeforeChangeHook<TypeWithID & { slug?: null | string }> =>
  async ({ data, operation, originalDoc, req }) => {
    if (
      operation !== 'update' ||
      !originalDoc?.slug ||
      data.slug === undefined ||
      data.slug === originalDoc.slug
    )
      return data
    const { payload } = req
    const { docs } = await payload.find({
      collection: pages as CollectionSlug,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: { location: { equals: originalDoc.id } },
    })
    const candidates = docs as { parent?: unknown }[]
    // A page's newest draft lives in the versions table only: a draft that
    // makes it the landing page holds the slug too, or it could not be
    // published.
    if (payload.collections[pages as CollectionSlug]?.config.versions?.drafts) {
      const { docs: drafts } = await payload.findVersions({
        collection: pages as CollectionSlug,
        depth: 0,
        overrideAccess: true,
        pagination: false,
        req,
        select: { version: { parent: true } },
        where: {
          and: [
            { latest: { equals: true } },
            { 'version.location': { equals: originalDoc.id } },
          ],
        },
      })
      for (const { version } of drafts)
        candidates.push(version as { parent?: unknown })
    }
    for (const page of candidates) {
      const parentId = getId(page.parent)
      if (!parentId) continue
      const hub = (await payload.db.findOne({
        collection: pages as CollectionSlug,
        req,
        where: { id: { equals: parentId } },
      })) as null | { path?: null | string }
      if (hub?.path !== LOCATION_SEGMENT) continue
      throw new ValidationError(
        {
          collection: LOCATIONS_SLUG,
          errors: [
            {
              message: `This location has a landing page with the slug "${originalDoc.slug}", where its contact card is served. To change the slug, take the location off that page, change the slug here and on the page, then set the location on the page again.`,
              path: 'slug',
            },
          ],
        },
        req.t,
      )
    }
    return data
  }

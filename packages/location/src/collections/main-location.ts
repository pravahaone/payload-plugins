import {
  APIError,
  isolateObjectProperty,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type FieldHook,
  type PayloadRequest,
  type Where,
} from 'payload'

import { lockRow, throwOnBulkErrors } from '@pravahaone/shared/payload'

import { LOCATIONS_SLUG } from '../slugs'
import type { Location } from '../types'

// server-strings: staff — locations are kept from the admin panel

/** The `context` key of the writes that unmark the previous main location. */
const MOVING_MAIN = 'pravahaMovingMainLocation'

/** Sets `main` to false on every other location, under their row locks. */
const clearOtherMains = async (
  req: PayloadRequest,
  except?: number | string,
) => {
  const others: Where = {
    and: [
      { main: { equals: true } },
      ...(except === undefined ? [] : [{ id: { not_equals: except } }]),
    ],
  }
  // The main location's row first: a second save that moves `main` at the
  // same moment waits here, and then clears this one's.
  const { docs: current } = await req.payload.find({
    collection: LOCATIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: {},
    where: others,
  })
  for (const { id } of current) {
    await lockRow(req, { collection: LOCATIONS_SLUG, id })
  }
  throwOnBulkErrors(
    await req.payload.update({
      collection: LOCATIONS_SLUG,
      context: { [MOVING_MAIN]: true },
      data: { main: false },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
      where: others,
    }),
  )
}

/**
 * Keeps exactly one location marked `main`: the first location created
 * becomes main, and marking another unmarks the others before the save.
 * Refuses to unmark the main location, since then none would be main.
 * `mainKey`'s unique index refuses the second of two first locations
 * created at once.
 */
export const ensureMainLocation: CollectionBeforeChangeHook<Location> = async ({
  context,
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (context[MOVING_MAIN]) return data
  if (operation === 'create') {
    if (data.main) {
      await clearOtherMains(req)
      return data
    }
    const existing = await req.payload.count({
      collection: LOCATIONS_SLUG,
      overrideAccess: true,
      req,
      where: { main: { equals: true } },
    })
    return existing.totalDocs === 0 ? { ...data, main: true } : data
  }
  if (originalDoc?.main && data.main === false) {
    throw new APIError(
      'One location is always the main one. Mark another location as main and this one stops being it.',
      400,
    )
  }
  if (data.main && !originalDoc?.main) {
    await clearOtherMains(req, originalDoc?.id)
  }
  return data
}

/**
 * Sets `mainKey` on the main location alone, so that its unique index allows
 * one main location.
 */
export const setMainKey: FieldHook = ({ data, originalDoc }) =>
  (data?.main ?? originalDoc?.main) ? 'main' : null

export const assertNotMainLocation: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const location = await req.payload.findByID({
    collection: LOCATIONS_SLUG,
    depth: 0,
    id,
    overrideAccess: true,
    req,
  })
  if (!location.main) return
  const others = await req.payload.count({
    collection: LOCATIONS_SLUG,
    overrideAccess: true,
    req,
    where: { id: { not_equals: id } },
  })
  if (others.totalDocs > 0) {
    throw new APIError(
      'This is the main location. Mark another location as main before deleting it.',
      409,
    )
  }
}

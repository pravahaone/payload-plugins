import type {
  CheckboxFieldValidation,
  NumberFieldSingleValidation,
  PayloadRequest,
  TextFieldSingleValidation,
} from 'payload'

import { getContentSlugMap } from '../../options'
import type { ContentKeyUnder } from '../../translations'
import {
  getListableEntry,
  getListingVariants,
  getOfferedViews,
} from './registry'

// Checked on the server against the registry the panel's selects were fed
// from, so a stale or hand-written value never reaches a page.

type Sibling = {
  collection?: null | string
  limit?: null | number
  populateBy?: null | string
  variant?: null | string
  view?: null | string
}

const t = (
  req: PayloadRequest,
  key: ContentKeyUnder<'content:listing.'>,
  vars?: Record<string, string>,
) => req.t(`content:listing.${key}` as never, vars as never)

/**
 * Returns the registration the block's items come from, by `populateBy`;
 * the pages' for the children of a page.
 */
const entryFor = (req: PayloadRequest, sibling: Sibling) => {
  if (sibling.populateBy === 'children') {
    return getListableEntry(
      req.payload.config,
      getContentSlugMap(req.payload).pages,
    )
  }
  return sibling.collection
    ? getListableEntry(req.payload.config, sibling.collection)
    : undefined
}

export const viewOfferedTo: {
  collection: TextFieldSingleValidation
  view: TextFieldSingleValidation
} = {
  collection: (value, { req, siblingData }) => {
    const sibling = siblingData as Sibling
    if (sibling.populateBy !== 'collection') return true
    if (!value) return t(req, 'collectionRequired')
    if (!getListableEntry(req.payload.config, value)) {
      return t(req, 'notListable', { collection: value })
    }
    return true
  },
  view: (value, { req, siblingData }) => {
    const sibling = siblingData as Sibling
    if (!value) return t(req, 'viewRequired')
    // Asked first, whatever the view was to show: a view with no variant is
    // refused for that, not for what a collection's items lack.
    if (getListingVariants(req.payload.config, value).length === 0) {
      return t(req, 'viewUndrawn', { view: value })
    }
    const entry = entryFor(req, sibling)
    if (
      entry &&
      !getOfferedViews(req.payload.config, entry).some((view) => view === value)
    ) {
      return t(req, 'viewNotFed', {
        collection: entry.collection,
        view: value,
      })
    }
    return true
  },
}

export const validateListingVariant: TextFieldSingleValidation = (
  value,
  { req, siblingData },
) => {
  const { view } = siblingData as Sibling
  if (!value || !view) return true
  const variants = getListingVariants(req.payload.config, view)
  if (!variants.some(({ name }) => name === value)) {
    return t(req, 'variantUnknown', { variant: value, view })
  }
  return true
}

export const validateListingLimit: NumberFieldSingleValidation = (
  value,
  { req, siblingData },
) => {
  const { populateBy, variant: chosen, view } = siblingData as Sibling
  if (!value || !view || populateBy === 'selection') return true
  const variants = getListingVariants(req.payload.config, view)
  const variant = variants.find(({ name }) => name === chosen) ?? variants[0]
  if (variant?.counts && !variant.counts.includes(value)) {
    return t(req, 'limitNotTaken', { counts: variant.counts.join(', ') })
  }
  return true
}

/**
 * Validates "this month, in any year", which narrows by the month stored
 * beside a date, so only a collection with a date precision can take it.
 */
export const validateThisMonthFilter: CheckboxFieldValidation = (
  value,
  { blockData, req },
) => {
  if (!value) return true
  const block = (blockData ?? {}) as Sibling
  if (block.populateBy !== 'collection' || !block.collection) return true
  const entry = getListableEntry(req.payload.config, block.collection)
  return entry && !entry.fields.dated ? t(req, 'thisMonthNotDated') : true
}

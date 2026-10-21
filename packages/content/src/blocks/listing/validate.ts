import type {
  CheckboxFieldValidation,
  NumberFieldSingleValidation,
  PayloadRequest,
  TextFieldSingleValidation,
} from 'payload'

import { contentSlugsOf } from '../../options'
import type { ContentKeyUnder } from '../../translations'
import { listableEntry, listingVariantsOf, viewsFor } from './registry'

// Checked on the server against the registry the panel's selects were fed
// from, so a stale or hand-written value never reaches a page.

type Sibling = {
  collection?: null | string
  limit?: null | number
  source?: null | string
  variant?: null | string
  view?: null | string
}

const t = (
  req: PayloadRequest,
  key: ContentKeyUnder<'content:listing.'>,
  vars?: Record<string, string>,
) => req.t(`content:listing.${key}` as never, vars as never)

/**
 * Returns the registration the block's items come from, by its source; the
 * pages' for the children of a page.
 */
const entryFor = (req: PayloadRequest, sibling: Sibling) => {
  if (sibling.source === 'children') {
    return listableEntry(req.payload.config, contentSlugsOf(req.payload).pages)
  }
  return sibling.collection
    ? listableEntry(req.payload.config, sibling.collection)
    : undefined
}

export const viewOfferedTo: {
  collection: TextFieldSingleValidation
  view: TextFieldSingleValidation
} = {
  collection: (value, { req, siblingData }) => {
    const sibling = siblingData as Sibling
    if (sibling.source !== 'collection') return true
    if (!value) return t(req, 'collectionRequired')
    if (!listableEntry(req.payload.config, value)) {
      return t(req, 'notListable', { collection: value })
    }
    return true
  },
  view: (value, { req, siblingData }) => {
    const sibling = siblingData as Sibling
    if (!value) return t(req, 'viewRequired')
    const entry = entryFor(req, sibling)
    if (entry) {
      if (!viewsFor(req.payload.config, entry).some((view) => view === value)) {
        return t(req, 'viewNotFed', {
          collection: entry.collection,
          view: value,
        })
      }
      return true
    }
    if (listingVariantsOf(req.payload.config, value).length === 0) {
      return t(req, 'viewUndrawn', { view: value })
    }
    return true
  },
}

export const variantOfView: TextFieldSingleValidation = (
  value,
  { req, siblingData },
) => {
  const { view } = siblingData as Sibling
  if (!value || !view) return true
  const variants = listingVariantsOf(req.payload.config, view)
  if (!variants.some(({ name }) => name === value)) {
    return t(req, 'variantUnknown', { variant: value, view })
  }
  return true
}

export const limitTakenByVariant: NumberFieldSingleValidation = (
  value,
  { req, siblingData },
) => {
  const { variant: chosen, view } = siblingData as Sibling
  if (!value || !view) return true
  const variants = listingVariantsOf(req.payload.config, view)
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
export const thisMonthOfDated: CheckboxFieldValidation = (
  value,
  { blockData, req },
) => {
  if (!value) return true
  const block = (blockData ?? {}) as Sibling
  if (block.source !== 'collection' || !block.collection) return true
  const entry = listableEntry(req.payload.config, block.collection)
  return entry && !entry.fields.dated ? t(req, 'thisMonthNotDated') : true
}

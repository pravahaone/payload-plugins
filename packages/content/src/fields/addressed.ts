import type { Config, Field, RelationshipField } from 'payload'
import { fieldHasSubFields } from 'payload/shared'

import { listableOf } from '../blocks/listing/registry'
import { registerAfterPlugins } from '../registry'

/**
 * Marks a relationship whose targets are every collection with an address: a link's `reference`, whatever field points a
 * visitor somewhere. Widened once every plugin has run, so a button or a
 * menu row can point at anything a module registered as listable with a
 * site path, not only at pages and posts.
 */
export const ADDRESSED = { addressed: true } as const

const isAddressed = (field: Field): field is RelationshipField =>
  field.type === 'relationship' && field.custom?.addressed === true

const walk = (
  fields: Field[],
  visit: (field: RelationshipField) => void,
): void => {
  for (const field of fields) {
    if (isAddressed(field)) visit(field)
    if (fieldHasSubFields(field)) walk(field.fields, visit)
    if (field.type === 'tabs') {
      for (const tab of field.tabs) walk(tab.fields, visit)
    }
    if (field.type === 'blocks') {
      for (const block of field.blocks) {
        if (typeof block === 'object') walk(block.fields, visit)
      }
    }
  }
}

/**
 * Widen every addressed relationship to the listable collections that have
 * a site path of their own. A collection whose items borrow another's
 * address, read through a relationship (an album's photo, listed at its
 * album's page), is not a place a link goes.
 */
const widenAddressed = (config: Config): void => {
  const known = new Set((config.collections ?? []).map(({ slug }) => slug))
  const addressed = listableOf(config)
    .filter(
      (entry) =>
        entry.href &&
        known.has(entry.collection) &&
        !(entry.addressField ?? 'slug').includes('.'),
    )
    .map((entry) => entry.collection)
  const visit = (field: RelationshipField) => {
    const current = Array.isArray(field.relationTo)
      ? field.relationTo
      : [field.relationTo]
    field.relationTo = [...new Set([...current, ...addressed])] as never
  }
  for (const collection of config.collections ?? [])
    walk(collection.fields, visit)
  for (const global of config.globals ?? []) walk(global.fields, visit)
  for (const block of config.blocks ?? []) walk(block.fields, visit)
}

/** Ask for the widening once every plugin has run. */
export const widenAddressedAfterPlugins = (config: Config): void =>
  registerAfterPlugins(config, widenAddressed)

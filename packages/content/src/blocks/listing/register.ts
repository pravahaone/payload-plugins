import type {
  Block,
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionConfig,
  CollectionSlug,
  Config,
  Field,
  GroupField,
  PayloadRequest,
  RelationshipField,
  TextField,
  TypeWithID,
} from 'payload'

import { hasSideEffectsDisabled } from '@pravahaone/shared/payload'

import { LISTING_TAG } from '../../lib/listing-tag'
import { getContentOptions, getContentSlugMap } from '../../options'
import { registerAfterPlugins } from '../../registry'
import { tr } from '../../translations/labels'
import { registerBlocks } from '../sets'
import { findField, listingBlock, VIEW_NAMES } from './config'
import { getFilterGroupName } from './get-filter-group-name'
import {
  getListableRegistrations,
  getListingVariants,
  registerListingVariants,
  getOfferedViews,
  type ListableEntry,
  type ListableFilter,
  type ListingVariant,
  type ListingView,
  type PanelLabel,
} from './registry'
import type { RegistrySelectProps, SelectLabel } from './select'

/** The name of the variant every view has. */
const DEFAULT_VARIANT = 'default'

/**
 * The plugin's variants of each view, for any item count. A view absent
 * here, such as the carousel, is offered once a plugin registers a variant
 * for it. The calendar's default variant is the agenda, the only one a
 * phone is shown; `month` adds the grid beside it at `md` and up.
 */
const CONTENT_LISTING_VARIANTS: Partial<
  Record<ListingView, readonly ListingVariant[]>
> = {
  calendar: [
    { label: tr('content:listing.variants.agenda'), name: DEFAULT_VARIANT },
    { label: tr('content:listing.variants.month'), name: 'month' },
  ],
  cards: [
    { label: tr('content:listing.variants.default'), name: DEFAULT_VARIANT },
  ],
  gallery: [
    { label: tr('content:listing.variants.default'), name: DEFAULT_VARIANT },
  ],
  list: [
    { label: tr('content:listing.variants.default'), name: DEFAULT_VARIANT },
  ],
  map: [
    { label: tr('content:listing.variants.default'), name: DEFAULT_VARIANT },
  ],
  schedule: [
    { label: tr('content:listing.variants.default'), name: DEFAULT_VARIANT },
  ],
  timeline: [
    { label: tr('content:listing.variants.default'), name: DEFAULT_VARIANT },
  ],
}

/**
 * Registers the listing block into the page and panel sets with the
 * plugin's variants, and completes its fields once every plugin has run,
 * from what was registered as listable. Returns the block, whose fields are
 * filled in place, so a test can read what the step did.
 */
export const installListing = (config: Config): Block => {
  const block = listingBlock()
  // A page's layout, and a header panel's widget slot,
  // where its items are read on the server before the panel draws them.
  registerBlocks(config, 'content', [{ block, sets: ['page', 'panel'] }])
  for (const [view, variants] of Object.entries(CONTENT_LISTING_VARIANTS)) {
    registerListingVariants(config, view as ListingView, variants ?? [])
  }
  registerAfterPlugins(config, (config) => completeListing(block, config))
  return config.blocks?.find(({ slug }) => slug === block.slug) ?? block
}

const purgeListings = (req: PayloadRequest) => {
  if (hasSideEffectsDisabled(req.context, 'disableRevalidate')) return
  getContentOptions(req.payload).revalidate?.tag(LISTING_TAG)
}

const revalidateListingsAfterChange: CollectionAfterChangeHook<TypeWithID> = ({
  doc,
  draft,
  req,
}) => {
  // A draft is not listed, and an autosave would purge every few moments.
  if (!draft) purgeListings(req)
  return doc
}

const revalidateListingsAfterDelete: CollectionAfterDeleteHook<TypeWithID> = ({
  doc,
  req,
}) => {
  purgeListings(req)
  return doc
}

/**
 * Adds hooks to every listable collection that purge the listings' cache
 * tag when one of its documents is saved or deleted, so a listing on a
 * cached page, or in the header, shows a post as soon as it is published
 * and drops it as soon as it is unpublished.
 */
const purgeListingsOnChange = (config: Config): void => {
  const listed = new Set(
    getListableRegistrations(config).map((entry) => entry.collection),
  )
  config.collections = (config.collections ?? []).map((collection) =>
    listed.has(collection.slug)
      ? {
          ...collection,
          hooks: {
            ...collection.hooks,
            afterChange: [
              ...(collection.hooks?.afterChange ?? []),
              revalidateListingsAfterChange,
            ],
            afterDelete: [
              ...(collection.hooks?.afterDelete ?? []),
              revalidateListingsAfterDelete,
            ],
          },
        }
      : collection,
  )
}

/**
 * Adds the listings' cache purge to every listable collection once every
 * plugin has run. Kept apart from the listing block, since it hooks
 * collections the plugin does not own.
 */
export const registerListingRevalidation = (config: Config): void =>
  registerAfterPlugins(config, purgeListingsOnChange)

export { getFilterGroupName }

/**
 * Returns a label as the registry select shows it: the panel's own
 * translation where the label is one (`tr`), else the string, else the
 * English of a localized label.
 */
export const getSelectLabel = (
  label: PanelLabel | undefined,
  fallback: string,
): SelectLabel => {
  if (typeof label === 'function') {
    return { key: label({ t: (key: string) => key } as never) }
  }
  if (typeof label === 'string') return label
  if (label && typeof label === 'object') {
    return label.en ?? Object.values(label)[0] ?? fallback
  }
  return fallback
}

const filterField = (filter: ListableFilter): Field => {
  if (filter.type === 'select') {
    return {
      name: filter.name,
      type: 'select',
      hasMany: true,
      label: filter.label,
      options: filter.options,
    }
  }
  const relationTo = filter.relationTo as CollectionSlug
  return filter.hasMany === false
    ? {
        name: filter.name,
        type: 'relationship',
        label: filter.label,
        relationTo,
      }
    : {
        name: filter.name,
        type: 'relationship',
        hasMany: true,
        label: filter.label,
        relationTo,
      }
}

const getClientProps = (field: TextField): RegistrySelectProps => {
  const component = field.admin?.components?.Field
  if (
    !component ||
    typeof component !== 'object' ||
    !('clientProps' in component)
  ) {
    throw new Error(
      `The listing block's "${field.name}" has no registry select.`,
    )
  }
  return component.clientProps as RegistrySelectProps
}

/**
 * Fills the block's fields from the registry: the collections offered,
 * each one's filters, the views its items can feed, the variants of each
 * view, and the targets of a hand-picked selection. Only collections the
 * config has are offered: a plugin may register a collection the app left
 * out.
 */
export const completeListing = (block: Block, config: Config): void => {
  const known = new Map(
    (config.collections ?? []).map((collection) => [
      collection.slug,
      collection,
    ]),
  )
  const entries = getListableRegistrations(config).filter((entry) =>
    known.has(entry.collection),
  )
  const dated = (entry: ListableEntry) =>
    entry.fields.date !== undefined || entry.fields.schedule !== undefined

  const collection = findField<TextField>(block.fields, 'collection')!
  getClientProps(collection).options = {
    '': entries.map((entry) => ({
      label: getSelectLabel(
        (known.get(entry.collection) as CollectionConfig).labels?.plural,
        entry.collection,
      ),
      value: entry.collection,
    })),
  }

  const viewOptions = (views: readonly ListingView[]) =>
    views.map((view) => ({
      label: { key: `content:listing.views.${view}` },
      value: view,
    }))
  const drawn = VIEW_NAMES.filter(
    (view) => getListingVariants(config, view).length > 0,
  )
  const everyEntry = drawn.filter((view) =>
    entries.every((entry) => getOfferedViews(config, entry).includes(view)),
  )
  const pages = entries.find(
    (entry) => entry.collection === getContentSlugMap(config).pages,
  )
  const view = findField<TextField>(block.fields, 'view')!
  getClientProps(view).options = {
    'children:': viewOptions(
      pages ? getOfferedViews(config, pages) : everyEntry,
    ),
    'selection:': viewOptions(everyEntry),
    ...Object.fromEntries(
      entries.map((entry) => [
        `collection:${entry.collection}`,
        viewOptions(getOfferedViews(config, entry)),
      ]),
    ),
  }

  const variant = findField<TextField>(block.fields, 'variant')!
  getClientProps(variant).options = Object.fromEntries(
    drawn.map((view) => [
      view,
      getListingVariants(config, view).map((look) => ({
        label: getSelectLabel(look.label, look.name),
        value: look.name,
      })),
    ]),
  )

  const filters = findField<GroupField>(block.fields, 'filters')!
  filters.fields = entries.flatMap((entry) =>
    entry.filters && entry.filters.length > 0
      ? [
          {
            name: getFilterGroupName(entry.collection),
            type: 'group',
            admin: {
              condition: (_, __, { blockData }) =>
                blockData?.collection === entry.collection,
              hideGutter: true,
            },
            fields: entry.filters.map(filterField),
            label: false,
          } satisfies GroupField,
        ]
      : [],
  )

  const window = findField<GroupField>(block.fields, 'window')!
  window.admin = {
    ...window.admin,
    condition: (_, __, { blockData }) => {
      if (blockData?.populateBy !== 'collection') return false
      const entry = entries.find(
        ({ collection }) => collection === blockData.collection,
      )
      return entry ? dated(entry) : false
    },
  }

  const selectedDocs = findField<RelationshipField>(
    block.fields,
    'selectedDocs',
  )!
  selectedDocs.relationTo = entries.map((entry) => entry.collection) as never
}

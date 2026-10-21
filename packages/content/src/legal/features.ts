import type {
  CollectionConfig,
  CollectionSlug,
  Config,
  OptionObject,
  Payload,
} from 'payload'

import { contentSlugsOf } from '../options'
import { policyOf } from './policy'

/** Where the legal documents' collection keeps the feature tag's options, filled from the site's policy once every plugin has run. */
export const FEATURE_OPTIONS = 'pravahaLegalFeatures'

/** The feature tag's options on the legal documents' collection, to fill in place; none where the collection has no tag. */
const featureOptionsOf = (
  collection: Pick<CollectionConfig, 'custom'> | undefined,
): OptionObject[] | undefined =>
  collection?.custom?.[FEATURE_OPTIONS] as OptionObject[] | undefined

/**
 * Fill the feature tag's options with every feature the site's policy
 * declares by now. Content's closing plugin fills them; a site that
 * declares features later still fills them again once it has.
 */
export const fillLegalFeatures = (config: Config): void => {
  const legal = config.collections?.find(
    ({ slug }) => slug === contentSlugsOf(config).legalDocuments,
  )
  const options = featureOptionsOf(legal)
  options?.splice(
    0,
    options.length,
    ...[...policyOf(config).features].map(([value, { label }]) => ({
      label,
      value,
    })),
  )
}

/** What a form keeps its submissions for where it says nothing, as the deleting job reads it. */
const DEFAULT_KEEP_DAYS = '180'

/**
 * What each form keeps its submissions for, in days or `forever`; a site
 * with no form yet keeps what a new one would. A policy reads it for what
 * the forms decide.
 */
export const formRetention = async (payload: Payload): Promise<string[]> => {
  const { docs } = await payload.find({
    // Read untyped, so a site whose generated types lack the forms reads
    // them too.
    collection: contentSlugsOf(payload).forms as CollectionSlug,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { keepFor: true } as never,
  })
  const kept = docs.map(
    (doc) => (doc as { keepFor?: null | string }).keepFor ?? DEFAULT_KEEP_DAYS,
  )
  return kept.length > 0 ? kept : [DEFAULT_KEEP_DAYS]
}

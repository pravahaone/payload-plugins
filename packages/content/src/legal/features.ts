import type {
  CollectionConfig,
  CollectionSlug,
  Config,
  OptionObject,
  Payload,
} from 'payload'

import { getContentSlugMap } from '../options'
import { getContentPolicy } from './policy'

/** The `custom` key of the feature tag's options on the legal documents. */
export const FEATURE_OPTIONS = 'pravahaLegalFeatures'

/** Returns the feature tag's options to fill in place, or undefined. */
const getFeatureOptions = (
  collection: Pick<CollectionConfig, 'custom'> | undefined,
): OptionObject[] | undefined =>
  collection?.custom?.[FEATURE_OPTIONS] as OptionObject[] | undefined

/**
 * Fills the feature tag's options with every feature `legal.policy`
 * declares. Content's closing plugin calls it once every plugin has run;
 * calling it again replaces the options.
 */
export const completeLegalFeatureOptions = (config: Config): void => {
  const legal = config.collections?.find(
    ({ slug }) => slug === getContentSlugMap(config).legalDocuments,
  )
  const options = getFeatureOptions(legal)
  options?.splice(
    0,
    options.length,
    ...[...getContentPolicy(config).features].map(([value, { label }]) => ({
      label,
      value,
    })),
  )
}

/** The days a form keeps its submissions where it sets none. */
const DEFAULT_KEEP_DAYS = '180'

/**
 * Returns how long each form keeps its submissions, in days or `forever`;
 * with no form yet, what a new one would. For a legal policy to read.
 */
export const getFormRetentionDays = async (
  payload: Payload,
): Promise<string[]> => {
  const { docs } = await payload.find({
    // Read untyped, so an app whose generated types lack the forms reads
    // them too.
    collection: getContentSlugMap(payload).forms as CollectionSlug,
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

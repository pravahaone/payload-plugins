/**
 * The registries other plugins write to and read back: the block sets, the
 * listing block's and the search index's collections, and the panel's
 * select over a text field. It imports none of the plugin, so a plugin that
 * registers does not type-check content's code against an app without its
 * collections.
 *
 * @packageDocumentation
 */
export {
  addListableFilters,
  getListableEntry,
  getListableRegistrations,
  registerListable,
  registerListingVariants,
  getOfferedViews,
  type ListableEntry,
  type ListableFilter,
  type ListableOccurrence,
  type ListingVariant,
  type ListingView,
} from './blocks/listing/registry'
export {
  REGISTRY_SELECT,
  type RegistrySelectProps,
} from './blocks/listing/select'
export {
  getBlockSet,
  registerBlocks,
  type BlockRegistration,
  type BlockSetName,
} from './blocks/sets'
export {
  registerSearchable,
  registerSearchAccess,
  getSearchableRegistrations,
  getPassedSearchAccessValues,
  type SearchableEntry,
  type SearchAccess,
} from './search/registry'
export {
  resolveReaderLinks,
  getContentRegistry,
  registerAfterPlugins,
  registerReaderLinks,
  type ContentRegistry,
  type ReaderLinks,
  type ReaderLinksContext,
} from './registry'

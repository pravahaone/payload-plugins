import type { CollectionConfig } from 'payload'

/** An app's override of a collection a plugin makes; it keeps the slug. */
export type CollectionOverride = (args: {
  defaultCollection: CollectionConfig
}) => CollectionConfig | Promise<CollectionConfig>

/**
 * Returns `defaultCollection` as the app's override returns it, or as it is
 * where there is none. Throws when the override renames the collection,
 * since other plugins name it by its slug; `plugin` names the plugin in the
 * error.
 */
export const applyCollectionOverride = async (
  plugin: string,
  defaultCollection: CollectionConfig,
  override: CollectionOverride | undefined,
): Promise<CollectionConfig> => {
  const collection = override
    ? await override({ defaultCollection })
    : defaultCollection
  if (collection.slug !== defaultCollection.slug) {
    throw new Error(
      `${plugin}: the override of "${defaultCollection.slug}" renames it "${collection.slug}"; other plugins name it by its slug.`,
    )
  }
  return collection
}

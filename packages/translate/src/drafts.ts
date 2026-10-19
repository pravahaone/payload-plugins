/**
 * Returns whether a collection or global keeps drafts, read from its server
 * or client config.
 */
export const keepsDrafts = (
  entity: { versions?: unknown } | undefined,
): boolean =>
  Boolean(
    entity?.versions &&
    typeof entity.versions === 'object' &&
    (entity.versions as { drafts?: unknown }).drafts,
  )

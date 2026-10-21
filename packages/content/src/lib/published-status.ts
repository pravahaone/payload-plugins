/**
 * Whether a `_status` says published. Payload keeps the status per language
 * wherever a collection has a localized field, and under `locale: 'all'`
 * it is an object by language; a document is published once it is in any.
 */
export const isPublished = (status: unknown): boolean =>
  status === 'published' ||
  (typeof status === 'object' &&
    status !== null &&
    Object.values(status as Record<string, unknown>).includes('published'))

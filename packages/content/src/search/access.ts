import type { Access } from 'payload'

import { getPassedSearchAccessValues } from './registry'

/**
 * Grants read access to the search index. A row carries its source's
 * `access` value where the source has one, so the document is found only by
 * a reader who passes it; a row without one is public. Which values a
 * reader passes is for the plugin that sets them to say
 * (`registerSearchAccess`).
 * The searches run as an anonymous reader; this rule keeps that true
 * whoever queries the index.
 */
export const canReadSearchIndex: Access = ({ req }) => ({
  or: [
    { access: { exists: false } },
    { access: { in: ['public', ...getPassedSearchAccessValues(req)] } },
  ],
})

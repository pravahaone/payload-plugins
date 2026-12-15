import type { CollectionSlug, Field, LabelFunction } from 'payload'

import type { BylineMode } from '../lib/format-byline'

type Text = (args: Pick<Parameters<LabelFunction>[0], 't'>) => string

/**
 * Builds the byline fields, as `mode` offers them: `byline`, the
 * biographies, and `printedByline`, names printed as written, with no
 * record behind them. `getBylineNames` reads both, the linked first. Neither
 * is required, so a document may name nobody.
 */
export const bylineFields = ({
  descriptions,
  labels,
  mode,
  position,
  relationTo,
}: {
  descriptions: { byline: Text; printedByline: Text }
  labels: { name: Text; printedByline: Text }
  mode: BylineMode
  position?: 'sidebar'
  relationTo: CollectionSlug
}): Field[] => {
  const linked: Field = {
    name: 'byline',
    type: 'relationship',
    admin: { description: descriptions.byline, position },
    hasMany: true,
    relationTo,
  }
  const printed: Field = {
    name: 'printedByline',
    type: 'array',
    admin: { description: descriptions.printedByline, position },
    fields: [
      {
        name: 'name',
        type: 'text',
        label: labels.name,
        // Localized, as a biography's name is.
        localized: true,
        required: true,
      },
    ],
    label: labels.printedByline,
  }
  return mode === 'linked'
    ? [linked]
    : mode === 'printed'
      ? [printed]
      : [linked, printed]
}

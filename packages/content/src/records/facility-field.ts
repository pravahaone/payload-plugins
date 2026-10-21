import type { CollectionSlug, RelationshipField } from 'payload'

import { RECORD_SLUGS } from './plugin'

/**
 * Builds the relationship to the facility a document names, such as the
 * hall an event is held in or the building a room is in.
 */
export const facilityField = ({
  facilities = RECORD_SLUGS.facilities,
  name = 'facility',
  required = false,
}: {
  /** The facilities collection's slug. @default 'facilities' */
  facilities?: string
  /** The field's name on the document. @default 'facility' */
  name?: string
  /** Whether every document must name one. @default false */
  required?: boolean
} = {}): RelationshipField => ({
  name,
  type: 'relationship',
  relationTo: facilities as CollectionSlug,
  required,
})

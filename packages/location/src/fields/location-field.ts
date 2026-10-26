import type { RelationshipField } from 'payload'
import { deepMergeWithSourceArrays } from 'payload/shared'

import type { ListableFilter } from '@pravahaone/payload-content/registries'

import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Returns the `location` relationship field, for any collection whose
 * documents belong to a location. Optional by default; pass `required: true`
 * where a document must have one, such as a room or an event. `overrides`
 * deep-merge over the generated field.
 */
export const locationField = ({
  required = false,
  overrides = {},
}: {
  required?: boolean
  overrides?: Partial<RelationshipField>
} = {}): RelationshipField => {
  const generated: RelationshipField = {
    name: 'location',
    type: 'relationship',
    relationTo: LOCATIONS_SLUG,
    required,
    admin: {
      description: required
        ? tr('location:locationRequiredDescription')
        : tr('location:locationOptionalDescription'),
      position: 'sidebar',
    },
  }

  return deepMergeWithSourceArrays(generated, overrides)
}

/**
 * The `location` relationship as a listing's filter, for a plugin that
 * registers a collection carrying {@link locationField} for listings.
 */
export const LOCATION_FILTER: ListableFilter = {
  label: tr('location:locationLabel'),
  name: 'location',
  relationTo: LOCATIONS_SLUG,
  type: 'relationship',
}

import type { Block } from 'payload'

import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

export const LOCATION_HEADER_SLUG = 'locationHeader'

/**
 * The `locationHeader` block, for an editor to place on a page about a
 * location: the app renders the location it names as its address with
 * directions, its phones, its hours, "Save to Contacts" and its schema.org
 * `Place` data.
 */
export const locationHeaderBlock: Block = {
  slug: LOCATION_HEADER_SLUG,
  interfaceName: 'LocationHeaderBlock',
  labels: {
    plural: tr('location:locationHeaders'),
    singular: tr('location:locationHeader'),
  },
  fields: [
    {
      name: 'location',
      type: 'relationship',
      relationTo: LOCATIONS_SLUG,
      required: true,
      admin: {
        description: tr('location:locationHeaderLocationDescription'),
      },
    },
  ],
}

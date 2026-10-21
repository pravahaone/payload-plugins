import type { ArrayField, CollectionSlug, Field } from 'payload'
import { deepMergeWithSourceArrays } from 'payload/shared'

import type { LinkAppearances } from './link'
import { link } from './link'

type LinkGroupType = (options?: {
  appearances?: LinkAppearances[] | false
  overrides?: Partial<ArrayField>
  /** What each link may point at before it is widened, as `link()` takes it. */
  relationTo?: CollectionSlug[]
}) => Field

export const linkGroup: LinkGroupType = ({
  appearances,
  overrides = {},
  relationTo,
} = {}) => {
  const generatedLinkGroup: Field = {
    name: 'links',
    type: 'array',
    fields: [
      link({
        appearances,
        relationTo,
      }),
    ],
    admin: {
      initCollapsed: true,
    },
  }

  return deepMergeWithSourceArrays(generatedLinkGroup, overrides)
}

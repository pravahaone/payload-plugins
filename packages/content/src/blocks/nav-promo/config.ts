import type { Block } from 'payload'

import { optionalLink } from '../../fields/optional-link'
import { getLinkTargets, getSlug, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'

/**
 * Builds the promo card block: the card that can sit beside a mega-menu
 * panel's columns.
 *
 * A block and not a group, so the panel's widget slot can take another
 * block type with no migration of existing rows. `interfaceName` gives the
 * block a named generated type that components import, instead of an
 * anonymous inline one.
 */
export const navPromoBlock = (slugs: ContentSlugMap): Block => ({
  slug: 'navPromo',
  fields: [
    {
      name: 'eyebrow',
      type: 'text',
      admin: {
        description: tr('content:blocks.promoEyebrowDescription'),
      },
      localized: true,
    },
    {
      name: 'heading',
      type: 'text',
      localized: true,
      required: true,
    },
    {
      name: 'body',
      type: 'textarea',
      admin: { rows: 3 },
      localized: true,
    },
    {
      name: 'image',
      type: 'upload',
      admin: {
        description: tr('content:blocks.promoImageDescription'),
      },
      relationTo: getSlug(slugs, 'media'),
    },
    /*
      Optional: a promo card may have no call to action, and `link()` would
      make the label required.
    */
    optionalLink({ admin: { hideGutter: true } }, getLinkTargets(slugs)),
  ],
  interfaceName: 'NavPromoBlock',
  labels: {
    plural: tr('content:blocks.promoCards'),
    singular: tr('content:blocks.promoCard'),
  },
})

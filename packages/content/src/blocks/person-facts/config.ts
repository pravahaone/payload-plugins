import type { Block, CollectionSlug } from 'payload'

import { tr } from '../../translations/labels'

const PERSON_FACTS_SLUG = 'personFacts'

/**
 * Builds the person facts block: a person's facts on their page, read from
 * one biography (the portrait, the name and the name in its own script,
 * birth and death as far as known, the earlier name, the role and the
 * tenure), so the page and every card that names the person agree. A block
 * and not a hero type, since a hero has only the page's own fields.
 * `biographies` is the biographies collection's slug.
 */
export const personFactsBlock = (biographies: CollectionSlug): Block => ({
  slug: PERSON_FACTS_SLUG,
  interfaceName: 'PersonFactsBlock',
  labels: {
    plural: tr('content:blocks.personFactsPlural'),
    singular: tr('content:blocks.personFacts'),
  },
  fields: [
    {
      name: 'biography',
      type: 'relationship',
      admin: {
        description: tr('content:blocks.personFactsBiographyDescription'),
      },
      label: tr('content:blocks.personFactsBiography'),
      relationTo: biographies,
      required: true,
    },
  ],
})

import type { Block, OptionObject } from 'payload'

import { tr } from '../../translations/labels'

/** The inline block's slug, as the stored nodes and the Markdown name it. */
export const LEGAL_FEATURE_BLOCK = 'legalFeature'

/**
 * Builds the legal feature block: a tag at the start of a passage of a
 * legal document naming the feature it covers (text messages, signing in
 * with Google). What each locale's text covers is read from these tags, so
 * coverage is what the text holds. The page prints nothing for it.
 * `options` is filled in place, once every plugin has run, with every
 * feature `legal.policy` declares.
 */
export const legalFeatureBlock = (options: OptionObject[]): Block => ({
  slug: LEGAL_FEATURE_BLOCK,
  admin: {
    components: {
      Label: '@pravahaone/payload-content/rsc#LegalFeatureLabel',
    },
  },
  fields: [
    {
      name: 'feature',
      type: 'select',
      options,
      required: true,
      admin: { description: tr('content:legal.featureDescription') },
    },
  ],
  interfaceName: 'LegalFeatureBlock',
  labels: {
    plural: tr('content:legal.featureLabels'),
    singular: tr('content:legal.featureLabel'),
  },
  // Written in Markdown as `<legalFeature feature="texts"/>`.
  jsx: {
    export: ({ fields }) => ({ props: { feature: fields.feature } }),
    import: ({ props }) => ({
      feature: typeof props.feature === 'string' ? props.feature : '',
    }),
  },
})

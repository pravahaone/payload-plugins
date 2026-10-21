import type { Block } from 'payload'

import { tr } from '../../translations/labels'

/** The inline block's slug, as the stored nodes and the Markdown name it. */
export const LEGAL_VALUE_BLOCK = 'legalValue'

/**
 * The legal value block: a value a legal document states by name, inline
 * in its sentence. Either a number a setting decides ("we can reopen it
 * for 30 days"), which the plugin fills each time the document is saved,
 * or one of the app's own (its postal address), which an editor writes.
 * One still empty or in brackets keeps the document from being published.
 * The page prints the stored value, so a published text never changes by
 * itself; the sentence around it is the editors', in each locale.
 */
export const legalValueBlock: Block = {
  slug: LEGAL_VALUE_BLOCK,
  admin: {
    components: { Label: '@pravahaone/payload-content/rsc#LegalValueLabel' },
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      admin: { description: tr('content:legal.valueNameDescription') },
    },
    {
      name: 'value',
      type: 'text',
      admin: { description: tr('content:legal.valueDescription') },
    },
  ],
  interfaceName: 'LegalValueBlock',
  // Written in Markdown as `<legalValue name="accountRecoveryDays"/>`, or
  // with the app's own value, `<legalValue name="postalAddress" value="…"/>`.
  jsx: {
    export: ({ fields }) => ({
      props: {
        name: fields.name,
        ...(fields.value ? { value: fields.value } : {}),
      },
    }),
    import: ({ props }) => ({
      name: typeof props.name === 'string' ? props.name : '',
      value: typeof props.value === 'string' ? props.value : '',
    }),
  },
}

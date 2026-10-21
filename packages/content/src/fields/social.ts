import type { Field, GroupField } from 'payload'
import { deepMergeWithSourceArrays } from 'payload/shared'

import { socialTypeLabels } from '../lib/social'
import { tr } from '../translations/labels'

/**
 * Builds a link to the organization's page on a social network: the
 * network, its URL and, in each locale, what the link says. `overrides` is
 * merged over the group.
 */
export const social = ({
  overrides = {},
}: { overrides?: Partial<GroupField> } = {}): Field => {
  const socialLinkResult: GroupField = {
    name: 'link',
    type: 'group',
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'network',
            type: 'select',
            admin: {
              width: '20%',
            },
            options: Object.entries(socialTypeLabels).map(([key, label]) => ({
              label,
              value: key,
            })),
            required: true,
          },
          {
            name: 'url',
            label: tr('content:link.url'),
            type: 'text',
            admin: {
              width: '30%',
            },
            required: true,
          },
          {
            name: 'label',
            type: 'text',
            localized: true,
          },
        ],
      },
    ],
  }

  return deepMergeWithSourceArrays(socialLinkResult, overrides)
}

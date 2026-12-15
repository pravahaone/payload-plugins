import {
  BoldFeature,
  InlineToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  LinkFeature,
  ParagraphFeature,
} from '@payloadcms/richtext-lexical'
import type {
  ArrayFieldValidation,
  BlocksFieldValidation,
  BlockSlug,
  Field,
  PayloadRequest,
  TextFieldSingleValidation,
} from 'payload'

import { getSelectLabel } from '../../blocks/listing/register'
import {
  REGISTRY_SELECT,
  type RegistrySelectProps,
} from '../../blocks/listing/select'
import { link } from '../../fields/link'
import { optionalLink } from '../../fields/optional-link'
import { getLinkTargets, getSlug, type ContentSlugMap } from '../../slugs'
import type { ContentKeyUnder } from '../../translations'
import { tr } from '../../translations/labels'
import { NAV_ICONS } from './nav-icons'
import {
  DEFAULT_PANEL_PRESET,
  findPanelPreset,
  isWithinBounds,
  type PanelPreset,
} from './presets'

/**
 * Returns the presets' validators, checked on the server against the list
 * the panel's select was fed from: the layout must be one offered, and the
 * groups, the rows of each and the widget must be counts the layout lays
 * out. `layout` is a sibling of the fields it governs, so each reads it from
 * `siblingData`; a panel with no layout uses the default preset.
 */
const presetRules = (presets: readonly PanelPreset[]) => {
  const t = (
    req: PayloadRequest,
    key: ContentKeyUnder<'content:panelPreset.'>,
    vars?: Record<string, string>,
  ) => req.t(`content:panelPreset.${key}` as never, vars as never)
  const chosen = (siblingData: unknown): PanelPreset | undefined => {
    const { layout } = (siblingData ?? {}) as { layout?: null | string }
    return findPanelPreset(presets, layout || DEFAULT_PANEL_PRESET)
  }
  const range = ([min, max]: readonly [number, number]) =>
    min === max ? String(min) : `${min}–${max}`
  const validateLayout: TextFieldSingleValidation = (value, { req }) =>
    !value || findPanelPreset(presets, value)
      ? true
      : t(req, 'unknown', { layout: String(value) })
  const validateGroups: ArrayFieldValidation = (
    value,
    { req, siblingData },
  ) => {
    const preset = chosen(siblingData)
    const count = Array.isArray(value) ? value.length : 0
    if (!preset || count === 0) return true
    if (!isWithinBounds(count, preset.groups)) {
      return t(req, 'groups', { count: range(preset.groups) })
    }
    if (preset.items) {
      const rows = (value as { items?: unknown[] }[]).map(
        (group) => group.items?.length ?? 0,
      )
      if (rows.some((count) => !isWithinBounds(count, preset.items!))) {
        return t(req, 'items', { count: range(preset.items) })
      }
    }
    return true
  }
  const validateWidget: BlocksFieldValidation = (
    value,
    { req, siblingData },
  ) => {
    const preset = chosen(siblingData)
    const count = Array.isArray(value) ? value.length : 0
    if (!preset) return true
    if (preset.widget === 'none' && count > 0) return t(req, 'noWidget')
    if (preset.widget === 'required' && count === 0) {
      return t(req, 'widgetRequired')
    }
    return true
  }
  return {
    groups: validateGroups,
    layout: validateLayout,
    widget: validateWidget,
  }
}

const navRowFields = (slugs: ContentSlugMap): Field[] => [
  {
    type: 'row',
    fields: [
      {
        name: 'icon',
        type: 'select',
        admin: {
          description: tr('content:header.iconDescription'),
          width: '50%',
        },
        options: [...NAV_ICONS],
      },
      {
        name: 'iconMedia',
        type: 'upload',
        admin: {
          description: tr('content:header.iconUploadDescription'),
          width: '50%',
        },
        relationTo: getSlug(slugs, 'media'),
      },
    ],
  },
  link({
    appearances: false,
    overrides: {
      admin: { hideGutter: true },
    },
    relationTo: getLinkTargets(slugs),
  }),
  {
    name: 'description',
    type: 'textarea',
    admin: {
      description: tr('content:header.itemDescriptionDescription'),
      rows: 2,
    },
    localized: true,
  },
]

/**
 * Builds the header's navigation field, three levels deep:
 *
 * ```
 * navItems[]            the items on the bar, at most 6
 *   label               the text on the bar
 *   link                optional: an item may only open its panel
 *   panel
 *     layout            one of the presets
 *     heading / intro
 *     groups[]          the panel's columns, at most 4
 *       label
 *       items[]         rows: icon, link and description, 1 to 8
 *     cta               the link that closes the panel
 *     widget[]          at most one block of the `panel` set
 * ```
 *
 * `label` is its own field, not `link.label`, since an item need not be a
 * link. The panel is a group, not an array, since an item has one.
 */
export const navItemsField = (
  widgetBlocks: BlockSlug[],
  presets: readonly PanelPreset[],
  slugs: ContentSlugMap,
): Field => ({
  name: 'navItems',
  type: 'array',
  admin: {
    components: {
      RowLabel: '@pravahaone/payload-content/client#NavItemRowLabel',
    },
    initCollapsed: true,
  },
  fields: [
    {
      name: 'label',
      type: 'text',
      admin: {
        description: tr('content:header.labelDescription'),
      },
      localized: true,
      required: true,
    },
    /*
      `optionalLink`, not `link()`, which makes `reference` required: an item
      that only opens a panel has no link. Its own `label` is unused, since
      the text on the bar is the sibling `label`.
    */
    optionalLink(
      {
        admin: {
          description: tr('content:header.linkDescription'),
          hideGutter: true,
        },
      },
      getLinkTargets(slugs),
    ),
    {
      name: 'panel',
      type: 'group',
      admin: {
        description: tr('content:header.groupsDescription'),
      },
      fields: [
        // One of the presets, stored as text with a registry select so a new
        // preset needs no migration; the data below has one shape for all.
        {
          name: 'layout',
          type: 'text',
          admin: {
            components: {
              Field: {
                clientProps: {
                  options: {
                    '': presets.map((preset) => ({
                      label: getSelectLabel(
                        preset.label.startsWith('content:')
                          ? tr(preset.label as never)
                          : preset.label,
                        preset.name,
                      ),
                      value: preset.name,
                    })),
                  },
                } satisfies RegistrySelectProps,
                path: REGISTRY_SELECT,
              },
            },
            description: tr('content:panelPreset.description'),
          },
          defaultValue: DEFAULT_PANEL_PRESET,
          label: ({ t }) => t('general:layout'),
          validate: presetRules(presets).layout,
        },
        {
          name: 'heading',
          type: 'text',
          admin: {
            description: tr('content:header.panelHeadingDescription'),
          },
          localized: true,
        },
        {
          name: 'intro',
          type: 'textarea',
          admin: {
            description: tr('content:header.panelIntroDescription'),
            rows: 2,
          },
          localized: true,
        },
        {
          name: 'groups',
          type: 'array',
          admin: {
            components: {
              RowLabel: '@pravahaone/payload-content/client#GroupRowLabel',
            },
            initCollapsed: true,
          },
          validate: presetRules(presets).groups,
          fields: [
            {
              name: 'label',
              type: 'text',
              admin: {
                description: tr('content:header.groupHeadingDescription'),
              },
              localized: true,
            },
            {
              name: 'items',
              type: 'array',
              admin: {
                components: {
                  RowLabel: '@pravahaone/payload-content/client#ItemRowLabel',
                },
                initCollapsed: true,
              },
              fields: navRowFields(slugs),
              maxRows: 8,
              minRows: 1,
            },
          ],
          maxRows: 4,
        },
        {
          // The link that closes a panel ("All about us →"): the panel's own
          // call to action, apart from the item's `link`.
          name: 'cta',
          type: 'group',
          admin: { hideGutter: true },
          fields: [
            /*
              `optionalLink`: `link()` makes the label a `NOT NULL` column, so
              every item would need a call to action. Only a migration shows it.
            */
            optionalLink(
              { admin: { hideGutter: true } },
              getLinkTargets(slugs),
            ),
          ],
        },
        {
          name: 'widget',
          type: 'blocks',
          admin: {
            description: tr('content:header.widgetDescription'),
          },
          // The `panel` set: the promo card, the listing block, and any block
          // another plugin registers into it.
          blocks: widgetBlocks,
          maxRows: 1,
          validate: presetRules(presets).widget,
        },
      ],
    },
  ],
  maxRows: 6,
})

/**
 * Builds the header's fields on the right of the bar: its calls to action,
 * which an editor words, and its notices.
 */
export const utilityFields = (slugs: ContentSlugMap): Field[] => [
  {
    name: 'ctas',
    type: 'array',
    admin: {
      components: {
        RowLabel: '@pravahaone/payload-content/client#CtaRowLabel',
      },
      description: tr('content:header.ctasDescription'),
    },
    fields: [
      optionalLink({ admin: { hideGutter: true } }, getLinkTargets(slugs)),
      {
        name: 'appearance',
        type: 'select',
        admin: {
          description: tr('content:header.ctaFilledDescription'),
        },
        defaultValue: 'default',
        options: [
          { label: tr('content:header.ctaFilled'), value: 'default' },
          { label: tr('content:header.ctaOutline'), value: 'outline' },
        ],
      },
    ],
    // At most two, so each stays prominent.
    maxRows: 2,
  },
  {
    // An array: notices are unrelated and dismissed one by one.
    name: 'notifications',
    type: 'array',
    admin: {
      components: {
        RowLabel: '@pravahaone/payload-content/client#NoticeRowLabel',
      },
      description: tr('content:header.noticesDescription'),
      initCollapsed: true,
    },
    fields: [
      {
        name: 'message',
        type: 'richText',
        /*
          Links, bold and italic only, declared here since the app's default
          editor has more. A heading in a notice would enter every page's
          outline, and a strip a few lines tall has no room for lists or media.
        */
        editor: lexicalEditor({
          features: [
            ParagraphFeature(),
            BoldFeature(),
            ItalicFeature(),
            LinkFeature({
              enabledCollections: getLinkTargets(slugs),
            }),
            InlineToolbarFeature(),
          ],
        }),
        localized: true,
        required: true,
      },
      {
        name: 'tone',
        type: 'select',
        admin: {
          description: tr('content:header.noticeToneDescription'),
        },
        defaultValue: 'info',
        options: [
          { label: tr('content:header.noticeInfo'), value: 'info' },
          { label: tr('content:header.noticeUrgent'), value: 'urgent' },
        ],
      },
      {
        name: 'dismissible',
        type: 'checkbox',
        admin: {
          description: tr('content:header.noticeDismissibleDescription'),
        },
        defaultValue: true,
      },
    ],
    // No `maxRows`: an app may need several notices at once.
  },
]

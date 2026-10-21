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

import { selectLabel } from '../../blocks/listing/register'
import {
  REGISTRY_SELECT,
  type RegistrySelectProps,
} from '../../blocks/listing/select'
import { link } from '../../fields/link'
import { optionalLink } from '../../fields/optional-link'
import { linkTargetsOf, slugOf, type ContentSlugs } from '../../slugs'
import type { ContentKeyUnder } from '../../translations'
import { tr } from '../../translations/labels'
import { NAV_ICONS } from './nav-icons'
import {
  DEFAULT_PANEL_PRESET,
  panelPresetOf,
  within,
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
    return panelPresetOf(presets, layout || DEFAULT_PANEL_PRESET)
  }
  const range = ([min, max]: readonly [number, number]) =>
    min === max ? String(min) : `${min}–${max}`
  const layout: TextFieldSingleValidation = (value, { req }) =>
    !value || panelPresetOf(presets, value)
      ? true
      : t(req, 'unknown', { layout: String(value) })
  const groups: ArrayFieldValidation = (value, { req, siblingData }) => {
    const preset = chosen(siblingData)
    const count = Array.isArray(value) ? value.length : 0
    if (!preset || count === 0) return true
    if (!within(count, preset.groups)) {
      return t(req, 'groups', { count: range(preset.groups) })
    }
    if (preset.items) {
      const rows = (value as { items?: unknown[] }[]).map(
        (group) => group.items?.length ?? 0,
      )
      if (rows.some((count) => !within(count, preset.items!))) {
        return t(req, 'items', { count: range(preset.items) })
      }
    }
    return true
  }
  const widget: BlocksFieldValidation = (value, { req, siblingData }) => {
    const preset = chosen(siblingData)
    const count = Array.isArray(value) ? value.length : 0
    if (!preset) return true
    if (preset.widget === 'none' && count > 0) return t(req, 'noWidget')
    if (preset.widget === 'required' && count === 0) {
      return t(req, 'widgetRequired')
    }
    return true
  }
  return { groups, layout, widget }
}

const navRowFields = (slugs: ContentSlugs): Field[] => [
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
        relationTo: slugOf(slugs, 'media'),
      },
    ],
  },
  link({
    appearances: false,
    overrides: {
      admin: { hideGutter: true },
    },
    relationTo: linkTargetsOf(slugs),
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

export const navItemsField = (
  widgetBlocks: BlockSlug[],
  presets: readonly PanelPreset[],
  slugs: ContentSlugs,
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
      `optionalLink`, not `link({ enableLabel: false })`. `link()` marks
      `reference` as required, so a section that only opens a panel could not
      be saved with the link group left empty. See `fields/optional-link.ts`.

      The visible text is the sibling `label` above, so this group's own
      `label` is unused here and hidden.
    */
    optionalLink(
      {
        admin: {
          description: tr('content:header.linkDescription'),
          hideGutter: true,
        },
      },
      linkTargetsOf(slugs),
    ),
    {
      name: 'panel',
      type: 'group',
      admin: {
        description: tr('content:header.groupsDescription'),
      },
      fields: [
        // Which layout the panel is drawn with: one of the presets, stored as
        // text with a registry-fed select so a site's own is no
        // migration; the data below keeps one shape whichever is chosen.
        {
          name: 'layout',
          type: 'text',
          admin: {
            components: {
              Field: {
                clientProps: {
                  options: {
                    '': presets.map((preset) => ({
                      label: selectLabel(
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
          label: tr('content:panelPreset.label'),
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
          // The "All about us →" link that closes a panel. Distinct from the
          // top-level `link`: one is the bar item's destination, this is the
          // panel's own call to action, and a section often wants the second
          // without the first.
          name: 'cta',
          type: 'group',
          admin: { hideGutter: true },
          fields: [
            /*
              `optionalLink`, because `link()` makes the CTA's `label` a
              `varchar NOT NULL` column, which forces every nav item to carry a
              CTA label whether or not it has a CTA. The constraint only
              surfaces at `payload migrate`, not at type-check time.
            */
            optionalLink({ admin: { hideGutter: true } }, linkTargetsOf(slugs)),
          ],
        },
        {
          name: 'widget',
          type: 'blocks',
          admin: {
            description: tr('content:header.widgetDescription'),
          },
          // The `panel` set: the promo card, the
          // listing block, and whatever a module registers beside them.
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
 * The utilities on the right of the bar.
 *
 * The prominent call to action is a field, not a hardcoded button.
 * "Donate" is not universal: a shelter's headline action is "Volunteer", a
 * campaign's is "Sign the petition", a museum's is "Book tickets", and some
 * organizations take no donations at all. Nothing about one site's
 * wording belongs in the component.
 */
export const utilityFields = (slugs: ContentSlugs): Field[] => [
  {
    /*
      `ctas`, not `donation`: a field name that encodes one organization's
      priority makes every other site's headline action read as a
      workaround.
    */
    name: 'ctas',
    type: 'array',
    admin: {
      components: {
        RowLabel: '@pravahaone/payload-content/client#CtaRowLabel',
      },
      description: tr('content:header.ctasDescription'),
    },
    fields: [
      optionalLink({ admin: { hideGutter: true } }, linkTargetsOf(slugs)),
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
    /*
      Capped at 2, and the cap is the feature. Beyond two, nothing in the row
      is prominent: the bar becomes a second navigation and the primary action
      loses the emphasis it exists for.
    */
    maxRows: 2,
  },
  {
    /*
      An array rather than a group: a closure notice and a fundraising appeal
      are unrelated, arrive on different days, and are dismissed
      independently. A single group would force an editor to choose, or to
      concatenate two messages into one sentence.
    */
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
          A tiny feature set, not the project default. A notice
          is one or two sentences in a strip a few lines tall:

            - Links are the reason the message is rich text at all.
            - Bold and italic let an editor mark the operative word.
            - No headings. A heading inside a banner injects itself into every
              page's outline and breaks the heading order on all of them, the
              same reasoning that keeps the mega-menu column labels as styled
              `<p>` rather than `<h3>`.
            - No lists, media, blocks or horizontal rules. A notice that needs
              a list is a page, and the banner has nowhere to put an image.

          The site-wide default editor allows headings and every other root
          feature, so this editor is declared locally.
        */
        editor: lexicalEditor({
          features: [
            ParagraphFeature(),
            BoldFeature(),
            ItalicFeature(),
            LinkFeature({
              enabledCollections: linkTargetsOf(slugs),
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

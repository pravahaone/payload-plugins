import type { BlockSlug, GlobalConfig } from 'payload'

import { anyone, canManageHeaderAndFooter } from '../../access'
import type { ContentSlugs } from '../../slugs'
import { revalidateGlobal } from '../revalidate-global'
import { navItemsField, utilityFields } from './nav-fields'
import type { PanelPreset } from './presets'

/** The panel's widget blocks (the `panel` set), the presets a panel may be laid out as, and the slugs the global answers to and reaches for. */
export type HeaderOptions = {
  presets: readonly PanelPreset[]
  slugs: ContentSlugs
  widgetBlocks: BlockSlug[]
}

/** The header global: the bar's items, their panels, and the utility links. */
export const header = ({
  presets,
  slugs,
  widgetBlocks,
}: HeaderOptions): GlobalConfig => ({
  slug: slugs.header,
  access: {
    // The site's navigation is read by every visitor.
    read: anyone,
    // Payload gives an unstated global `update` to anyone signed in.
    update: canManageHeaderAndFooter,
  },
  fields: [
    navItemsField(widgetBlocks, presets, slugs),
    ...utilityFields(slugs),
  ],
  hooks: {
    afterChange: [revalidateGlobal],
  },
  versions: false,
})

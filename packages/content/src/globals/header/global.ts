import type { BlockSlug, GlobalConfig } from 'payload'

import { anyone, canManageHeaderAndFooter } from '../../access'
import type { ContentSlugMap } from '../../slugs'
import { revalidateGlobal } from '../revalidate-global'
import { navItemsField, utilityFields } from './nav-fields'
import type { PanelPreset } from './presets'

/**
 * What the header global is built from: the panel's widget blocks (the
 * `panel` set), the presets a panel may be laid out as, and the slugs it
 * answers to and links to.
 */
export type HeaderOptions = {
  presets: readonly PanelPreset[]
  slugMap: ContentSlugMap
  widgetBlocks: BlockSlug[]
}

/** Builds the header global: the bar's items, their panels, and utilities. */
export const createHeaderGlobal = ({
  presets,
  slugMap: slugs,
  widgetBlocks,
}: HeaderOptions): GlobalConfig => ({
  slug: slugs.header,
  access: {
    // The navigation is read by every visitor.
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

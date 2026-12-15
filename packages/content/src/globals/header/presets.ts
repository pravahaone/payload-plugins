import type { ContentTranslationKeys } from '../../translations'

/** How many of something a preset takes: inclusive bounds. */
export type Bounds = readonly [min: number, max: number]

/**
 * A layout of a bar item’s panel: a name, the panel's label for it, and the
 * counts it lays out well. The data (groups, rows, the call to action, the
 * widget) keeps one shape whichever is chosen, so changing preset loses
 * nothing; a preset changes how rows are drawn and which counts are refused.
 */
export type PanelPreset = {
  /** One line the panel shows an editor. */
  description: ContentTranslationKeys | (string & {})
  /** Groups the panel takes. */
  groups: Bounds
  /** Rows a group takes; the field's own bounds where unsaid. */
  items?: Bounds
  /**
   * The panel's label: a key in the `content` namespace, or a plain string
   * for the app's own preset.
   */
  label: ContentTranslationKeys | (string & {})
  /** What is stored; letters, digits and hyphens. */
  name: string
  /**
   * How a row is drawn: a plain link, an icon with a title and a line, or a
   * tile with a picture.
   */
  rows: 'described' | 'plain' | 'tiles'
  /** Whether the panel carries a widget beside the columns. */
  widget: 'none' | 'optional' | 'required'
}

/** The presets the panel offers. */
export const PANEL_PRESETS: readonly PanelPreset[] = [
  {
    description: 'content:panelPresets.linksDescription',
    groups: [1, 3],
    label: 'content:panelPresets.links',
    name: 'links',
    rows: 'plain',
    widget: 'none',
  },
  {
    description: 'content:panelPresets.describedDescription',
    groups: [1, 4],
    label: 'content:panelPresets.described',
    name: 'described',
    rows: 'described',
    widget: 'none',
  },
  {
    description: 'content:panelPresets.tilesDescription',
    groups: [1, 1],
    items: [2, 4],
    label: 'content:panelPresets.tiles',
    name: 'tiles',
    rows: 'tiles',
    widget: 'optional',
  },
  {
    description: 'content:panelPresets.featureDescription',
    groups: [1, 4],
    label: 'content:panelPresets.feature',
    name: 'feature',
    rows: 'described',
    widget: 'required',
  },
] satisfies readonly (Omit<PanelPreset, 'description' | 'label'> & {
  description: ContentTranslationKeys
  label: ContentTranslationKeys
})[]

/** The preset a panel that names no layout is drawn as. */
export const DEFAULT_PANEL_PRESET = 'described'

/** Returns the preset a stored value names, or undefined if not offered. */
export const findPanelPreset = (
  presets: readonly PanelPreset[],
  value: null | string | undefined,
): PanelPreset | undefined => presets.find((preset) => preset.name === value)

/** Returns whether a count lies within bounds. */
export const isWithinBounds = (count: number, [min, max]: Bounds): boolean =>
  count >= min && count <= max

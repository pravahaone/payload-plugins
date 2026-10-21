import { CONTENT_OPTIONS_KEY } from '../../slugs'

/** The listing map's base map as a site gives it: a MapLibre style's address, and the one for a dark scheme. */
export type BaseMapOption = { darkStyle?: null | string; style?: string }

/** The base map as the map view draws it: a style, and a dark one where there is one. */
export type BaseMap = { darkStyle?: string; style: string }

/** OpenFreeMap's Positron and its dark style: free, with no key, on OpenStreetMap's data, with no service guarantee. */
const OPENFREEMAP = {
  darkStyle: 'https://tiles.openfreemap.org/styles/dark',
  style: 'https://tiles.openfreemap.org/styles/positron',
}

/**
 * The base map a site chose, over OpenFreeMap's: a dark style of the
 * default's own only beside the default style, and none where it is null.
 */
export const resolveBaseMap = (option: BaseMapOption = {}): BaseMap => {
  const darkStyle =
    option.darkStyle === undefined && !option.style
      ? OPENFREEMAP.darkStyle
      : option.darkStyle
  return {
    ...(darkStyle ? { darkStyle } : {}),
    style: option.style ?? OPENFREEMAP.style,
  }
}

/**
 * The base map the module kept on a config, read with nothing beyond this
 * file, for code the site tier reaches; OpenFreeMap's where the plugin has
 * not run.
 */
export const keptBaseMapOf = (config: {
  custom?: Record<string, unknown>
}): BaseMap =>
  (config.custom?.[CONTENT_OPTIONS_KEY] as { map?: BaseMap } | undefined)
    ?.map ?? resolveBaseMap()

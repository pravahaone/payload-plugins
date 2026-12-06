import { CONTENT_OPTIONS_KEY } from '../../slugs'

/** The listing map's base map as a site gives it: a MapLibre style's address, and the one for a dark scheme. */
export type BaseMapOption = {
  /**
   * Whether a visitor is asked before the map loads, as they are unless
   * the host says otherwise: a third party's map learns the visitor's
   * address. A site that serves its own tiles, or accepts that request,
   * sets it false, and the map loads as it nears the screen.
   */
  ask?: boolean
  darkStyle?: null | string
  style?: string
}

/** The base map as the map view draws it: a style, and a dark one where there is one. */
export type BaseMap = {
  /** False where the map loads unasked. */
  ask?: false
  darkStyle?: string
  style: string
}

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
    ...(option.ask === false ? { ask: false as const } : {}),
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

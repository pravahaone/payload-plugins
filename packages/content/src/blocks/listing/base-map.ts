import { CONTENT_OPTIONS_KEY } from '../../slugs'

/** The `map` option: the listing map's base map, as MapLibre style URLs. */
export type BaseMapOption = {
  /**
   * Whether a visitor is asked before the map loads, since its tile server
   * learns their IP address; false loads it as it nears the screen.
   * @default true
   */
  ask?: boolean
  /** A dark scheme's style, or null. @default OpenFreeMap's, without `style` */
  darkStyle?: null | string
  /** The style's URL. @default OpenFreeMap's Positron */
  style?: string
}

/** The base map as the map view draws it: a style, and a dark one if set. */
export type BaseMap = {
  /** False where the map loads unasked. */
  ask?: false
  darkStyle?: string
  style: string
}

/** OpenFreeMap's styles: free and keyless, with no service guarantee. */
const OPENFREEMAP = {
  darkStyle: 'https://tiles.openfreemap.org/styles/dark',
  style: 'https://tiles.openfreemap.org/styles/positron',
}

/** Returns the base map, with the defaults `BaseMapOption` gives. */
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

/** Returns the base map kept on a config, OpenFreeMap's by default. */
export const getKeptBaseMap = (config: {
  custom?: Record<string, unknown>
}): BaseMap =>
  (config.custom?.[CONTENT_OPTIONS_KEY] as { map?: BaseMap } | undefined)
    ?.map ?? resolveBaseMap()

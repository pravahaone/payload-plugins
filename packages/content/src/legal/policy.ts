import { getTranslation, type I18nClient } from '@payloadcms/translations'
import type {
  Config,
  LabelFunction,
  Payload,
  SanitizedConfig,
  StaticLabel,
} from 'payload'

import { getContentOptions } from '../options'

/**
 * A number a legal document promises that a setting decides. `read`
 * returns it without its unit, which the sentence holds; `null` where it
 * does not apply.
 */
type PolicyValue = {
  label: LabelFunction | StaticLabel
  read: (payload: Payload) => null | Promise<null | string> | string
}

/**
 * What a legal document covers while a setting turns it on. `coveredBy`
 * names the document types that must: the privacy policy where it names
 * none, and the cookie policy too for what the browser keeps.
 */
export type PolicyFeature = {
  coveredBy?: readonly string[]
  label: LabelFunction | StaticLabel
  on: (payload: Payload) => boolean | Promise<boolean>
}

/** What a legal document may promise and cover, by the names its text uses. */
export type PolicyRegistrations = {
  features: ReadonlyMap<string, PolicyFeature>
  values: ReadonlyMap<string, PolicyValue>
}

/**
 * The `legal.policy` option: returns the app's privacy policy as the legal
 * documents read it, from the config they are asked on.
 */
export type LegalPolicy = (
  source: Config | Payload | SanitizedConfig,
) => PolicyRegistrations

const NONE: PolicyRegistrations = { features: new Map(), values: new Map() }

/** Returns every declared value and feature, by name; none without a policy. */
export const getContentPolicy = (
  source: Config | Payload | SanitizedConfig,
): PolicyRegistrations =>
  getContentOptions(source).legal.policy?.(source) ?? NONE

/** Returns the legal document types that must cover a feature while it's on. */
export const getCoveredBy = (feature: PolicyFeature): readonly string[] =>
  feature.coveredBy ?? ['privacy']

/**
 * Returns each declared value as the configuration has it now, by name:
 * `null` where the setting does not apply. A reader that throws is logged
 * and left out, since a value that could not be read is unknown, not gone.
 */
export const getLivePolicyValues = async (
  payload: Payload,
): Promise<Map<string, null | string>> => {
  const live = new Map<string, null | string>()
  for (const [name, value] of getContentPolicy(payload).values) {
    try {
      live.set(name, await value.read(payload))
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: `policy: the value ${name} could not be read; left as stated`,
      })
    }
  }
  return live
}

/** Returns the names of the declared features switched on now. */
export const getLivePolicyFeatures = async (
  payload: Payload,
): Promise<Set<string>> => {
  const on = new Set<string>()
  for (const [name, feature] of getContentPolicy(payload).features) {
    if (await Promise.resolve(feature.on(payload)).catch(() => false)) {
      on.add(name)
    }
  }
  return on
}

/** Returns a declared value's or feature's label, else its name. */
export const getPolicyLabel = (
  source: Config | Payload | SanitizedConfig,
  kind: keyof PolicyRegistrations,
  name: string,
  i18n: I18nClient,
): string => {
  const entry = getContentPolicy(source)[kind].get(name)
  return entry ? getTranslation(entry.label, i18n) : name
}

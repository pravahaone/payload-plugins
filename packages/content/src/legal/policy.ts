import { getTranslation, type I18nClient } from '@payloadcms/translations'
import type {
  Config,
  LabelFunction,
  Payload,
  SanitizedConfig,
  StaticLabel,
} from 'payload'

import { contentOptions } from '../options'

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

/** What a site declares a legal document may promise and cover, each by the name its text uses. */
export type PolicyRegistrations = {
  features: ReadonlyMap<string, PolicyFeature>
  values: ReadonlyMap<string, PolicyValue>
}

/**
 * The site's privacy policy as the legal documents read it, off the config
 * they are asked on: core's `policyOf` under Pravaha.
 */
export type LegalPolicy = (
  source: Config | Payload | SanitizedConfig,
) => PolicyRegistrations

const NONE: PolicyRegistrations = { features: new Map(), values: new Map() }

/** Every declared value and feature, by name; none where the site passed no policy. */
export const policyOf = (
  source: Config | Payload | SanitizedConfig,
): PolicyRegistrations => contentOptions(source).legal.policy?.(source) ?? NONE

/** The legal document types whose text must cover a feature while it is on: the privacy policy where it names none. */
export const coveredByOf = (feature: PolicyFeature): readonly string[] =>
  feature.coveredBy ?? ['privacy']

/**
 * Each declared value as the configuration has it now, by name: `null`
 * where the setting does not apply. A reader that throws is logged and
 * left out, since a value that could not be read is unknown, not gone.
 */
export const livePolicyValues = async (
  payload: Payload,
): Promise<Map<string, null | string>> => {
  const live = new Map<string, null | string>()
  for (const [name, value] of policyOf(payload).values) {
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

/** The names of the declared features switched on now. */
export const livePolicyFeatures = async (
  payload: Payload,
): Promise<Set<string>> => {
  const on = new Set<string>()
  for (const [name, feature] of policyOf(payload).features) {
    if (await Promise.resolve(feature.on(payload)).catch(() => false)) {
      on.add(name)
    }
  }
  return on
}

/** A declared value's or feature's label in the reader's language; its name where none is declared. */
export const policyLabel = (
  source: Config | Payload | SanitizedConfig,
  kind: keyof PolicyRegistrations,
  name: string,
  i18n: I18nClient,
): string => {
  const entry = policyOf(source)[kind].get(name)
  return entry ? getTranslation(entry.label, i18n) : name
}

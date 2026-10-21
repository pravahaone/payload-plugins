import {
  isolateObjectProperty,
  type CollectionBeforeChangeHook,
  type CollectionSlug,
  type PayloadRequest,
  type Where,
} from 'payload'

import { idOf } from '@pravahaone/shared'

/** The `redirects` collection the plugin installs. */
export const REDIRECTS_SLUG = 'redirects' as CollectionSlug

/** Who made a rule: the plugin, for a moved page, or a person. */
type RuleOrigin = 'automatic' | 'editor'

/** A destination: the document a rule sends a visitor to. */
export type Destination = { collection: CollectionSlug; id: number | string }

type Rule = {
  from: string
  id: number | string
  origin?: null | RuleOrigin
  to?: null | {
    reference?: null | { relationTo?: string; value?: unknown }
    type?: null | string
    url?: null | string
  }
}

const HOME = '/'

/** Set on a request the plugin makes to its own rule, so `keepOrigin` leaves it automatic. */
export const AUTOMATIC_CONTEXT = 'pravaha.redirects.automatic'

/**
 * A rule the plugin left becomes a person's the moment a person changes
 * it: an editor who is sure makes it permanent by hand, which also makes it
 * theirs. The plugin's own changes say so in
 * the request's context and keep it automatic; a change from the panel or
 * the API does not, and from then on the rule is never swept and stands on
 * its address like any hand-made one.
 */
export const keepOrigin: CollectionBeforeChangeHook<Rule> = ({
  context,
  data,
  operation,
  originalDoc,
}) => {
  if (
    operation === 'update' &&
    originalDoc?.origin === 'automatic' &&
    !context[AUTOMATIC_CONTEXT]
  ) {
    data.origin = 'editor'
  }
  return data
}

/**
 * A `from` as it is stored and matched: one leading slash, no trailing
 * one, no query, and no locale prefix. A rule is
 * entered once and applies in every language; the request's own locale is
 * put back on the destination.
 */
export const normalizeFrom = (
  value: string,
  locales: readonly string[],
): string => {
  let path = value.trim()
  const query = path.indexOf('?')
  if (query >= 0) path = path.slice(0, query)
  if (!path.startsWith('/')) path = `/${path}`
  path = path.replace(/\/{2,}/g, '/')
  const [, first, ...rest] = path.split('/')
  if (first && locales.includes(first)) path = `/${rest.join('/')}`
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  return path || HOME
}

/** The path a request is for, without the locale it was served under. */
export const unprefixed = (url: string, locale: string): string => {
  if (url === `/${locale}`) return HOME
  return url.startsWith(`/${locale}/`) ? url.slice(locale.length + 1) : url
}

/** Returns whether a rule sends visitors to this document. */
const pointsAt = (rule: Rule, destination: Destination): boolean =>
  rule.to?.type !== 'custom' &&
  rule.to?.reference?.relationTo === destination.collection &&
  String(idOf(rule.to.reference.value)) === String(destination.id)

const automaticRules = async (
  req: PayloadRequest,
  where: Where,
): Promise<Rule[]> => {
  const { docs } = await req.payload.find({
    collection: REDIRECTS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: { and: [{ origin: { equals: 'automatic' } }, where] },
  })
  return docs as unknown as Rule[]
}

const remove = async (req: PayloadRequest, rules: Rule[]): Promise<void> => {
  for (const rule of rules) {
    await req.payload.delete({
      collection: REDIRECTS_SLUG,
      id: rule.id,
      overrideAccess: true,
      req,
    })
  }
}

/**
 * The address `from` now belongs to a living document: every automatic
 * rule from it is deleted. Moving a page back
 * clears the memory of its move; a new page at an old address wins over
 * the page that left it. A hand-made rule is not swept, since a person put
 * it there; that one refuses the publish, in `followMoves`.
 */
export const sweepFrom = async (
  from: string,
  req: PayloadRequest,
): Promise<number> => {
  const rules = await automaticRules(req, { from: { equals: from } })
  await remove(req, rules)
  return rules.length
}

/**
 * A rule from an address a published document has left, to the document: a temporary redirect, so a move undone does not
 * loop for whoever cached a permanent one. An automatic rule already at
 * `from` is turned to the new destination rather than doubled; a hand-made
 * one there stands, since it already sends the old address somewhere a
 * person chose.
 */
export const leaveRule = async (
  from: string,
  destination: Destination,
  req: PayloadRequest,
): Promise<void> => {
  if (from === HOME) return
  const { docs } = await req.payload.find({
    collection: REDIRECTS_SLUG,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    where: { from: { equals: from } },
  })
  const [existing] = docs as unknown as Rule[]
  const to = {
    reference: { relationTo: destination.collection, value: destination.id },
    type: 'reference',
  }
  if (existing) {
    if (existing.origin !== 'automatic' || pointsAt(existing, destination)) {
      return
    }
    await req.payload.update({
      collection: REDIRECTS_SLUG,
      context: { [AUTOMATIC_CONTEXT]: true },
      depth: 0,
      id: existing.id,
      data: { to } as never,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    return
  }
  await req.payload.create({
    collection: REDIRECTS_SLUG,
    // Set on the request too: the `from` check lets an automatic rule stand
    // inside a plugin's segment, where a hand-made one may not.
    context: { [AUTOMATIC_CONTEXT]: true },
    data: {
      active: true,
      from,
      origin: 'automatic',
      to,
      type: '307',
    } as never,
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })
}

/**
 * Every automatic rule to a document goes with it: a rule to a
 * page that is gone, or no longer published, is a slower 404.
 */
export const dropRulesTo = async (
  destination: Destination,
  req: PayloadRequest,
): Promise<number> => {
  const rules = await automaticRules(req, {
    and: [
      { 'to.reference.relationTo': { equals: destination.collection } },
      { 'to.reference.value': { equals: destination.id } },
    ],
  })
  const own = rules.filter((rule) => pointsAt(rule, destination))
  await remove(req, own)
  return own.length
}

/**
 * The hand-made rule standing on `from`, if one is active: a person put it
 * there on purpose, so a page wanting the address is refused, by name, rather than the rule being swept.
 */
export const editorRuleAt = async (
  from: string,
  req: PayloadRequest,
): Promise<null | Rule> => {
  const { docs } = await req.payload.find({
    collection: REDIRECTS_SLUG,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { from: { equals: from } },
        { active: { equals: true } },
        { origin: { equals: 'editor' } },
      ],
    },
  })
  return (docs[0] as unknown as Rule | undefined) ?? null
}

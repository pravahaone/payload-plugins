import {
  isolateObjectProperty,
  type CollectionBeforeChangeHook,
  type CollectionSlug,
  type PayloadRequest,
  type Where,
} from 'payload'

import { getId } from '@pravahaone/shared'

/** The `redirects` collection Payload's redirects plugin installs. */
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

/**
 * The context key set on the plugin's own writes to a rule, so
 * `setRuleOrigin` leaves it automatic.
 */
export const AUTOMATIC_CONTEXT = 'pravaha.redirects.automatic'

/**
 * Marks a rule the plugin left as a person's once a person changes it, for
 * example making it permanent. The plugin's own changes set
 * `AUTOMATIC_CONTEXT` and keep it automatic; after a change from the panel
 * or the API, the rule is never removed by the plugin and holds its path
 * like any hand-made one.
 */
export const setRuleOrigin: CollectionBeforeChangeHook<Rule> = ({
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
 * Returns a `from` as it is stored and matched: one leading slash, no
 * trailing one, no query, and no locale prefix. A rule is entered once and
 * applies in every locale; the request's own locale is put back on the
 * destination.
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

/** Returns the path a request is for, without its locale prefix. */
export const removeLocalePrefix = (url: string, locale: string): string => {
  if (url === `/${locale}`) return HOME
  return url.startsWith(`/${locale}/`) ? url.slice(locale.length + 1) : url
}

/** Returns whether a rule sends visitors to this document. */
const pointsAt = (rule: Rule, destination: Destination): boolean =>
  rule.to?.type !== 'custom' &&
  rule.to?.reference?.relationTo === destination.collection &&
  String(getId(rule.to.reference.value)) === String(destination.id)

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
 * Deletes every automatic rule from `from`, a path a published document now
 * holds: moving a page back clears the rule its move left, and a new page
 * at an old path takes it over. A hand-made rule is not deleted; it
 * refuses the publish instead, in `createMoveRedirectHooks`.
 */
export const deleteAutomaticRulesFrom = async (
  from: string,
  req: PayloadRequest,
): Promise<number> => {
  const rules = await automaticRules(req, { from: { equals: from } })
  await remove(req, rules)
  return rules.length
}

/**
 * Makes sure a rule leads from a path a published document has left to the
 * document: a temporary redirect, so an undone move does not loop for
 * whoever cached a permanent one. An automatic rule already at `from` is
 * pointed at the new destination rather than doubled; a hand-made one there
 * stays, since a person chose where it sends the old path.
 */
export const ensureRedirectFrom = async (
  from: string,
  destination: Destination,
  req: PayloadRequest,
): Promise<void> => {
  if (from === HOME) return
  const existing = (await req.payload.findOne({
    collection: REDIRECTS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    where: { from: { equals: from } },
  })) as null | Rule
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
 * Deletes every automatic rule to a document that is deleted or no longer
 * published, since a rule to it would only be a slower 404.
 */
export const deleteAutomaticRulesTo = async (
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
 * Returns the active hand-made rule on `from`, if any: a person put it
 * there, so a page wanting the path is refused, naming the rule, rather
 * than the rule being deleted.
 */
export const getEditorRule = async (
  from: string,
  req: PayloadRequest,
): Promise<null | Rule> => {
  return (await req.payload.findOne({
    collection: REDIRECTS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    where: {
      and: [
        { from: { equals: from } },
        { active: { equals: true } },
        { origin: { equals: 'editor' } },
      ],
    },
  })) as null | Rule
}

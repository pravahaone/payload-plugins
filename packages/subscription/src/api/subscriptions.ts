import { answered, api, docsOf, read, send } from '@pravahaone/shared'

import { DEFAULT_TAGS_SLUG, SUBSCRIBERS_SLUG } from '../slugs'

/** A tag people may subscribe to, as the tags collection lists it. */
export type SubscriptionTag = {
  id: number | string
  newsletter?: { description?: null | string } | null
  slug: string
  title: string
}

const json = (body: unknown, headers: Record<string, string> = {}) => ({
  body: JSON.stringify(body),
  headers: { 'Content-Type': 'application/json', ...headers },
  method: 'POST' as const,
})

/**
 * Asks to subscribe an address to tags: the public form's request, which
 * starts a double opt-in. The endpoint answers the same whatever the
 * address's standing; the one refusal it reports is the captcha's (`403`),
 * after which nothing was written and no mail sent. Throws only when the
 * request itself fails.
 */
export const subscribe = async ({
  captchaToken,
  email,
  locale,
  name,
  source,
  tags,
}: {
  captchaToken?: null | string
  email: string
  locale: string
  name?: string
  source?: string
  tags: readonly string[]
}): Promise<{ ok: boolean; status: number }> => {
  const response = await fetch(
    `${api()}/${SUBSCRIBERS_SLUG}/subscribe`,
    json(
      { email, locale, name: name || undefined, source, tags },
      captchaToken ? { 'x-captcha-response': captchaToken } : {},
    ),
  )
  return { ok: response.ok, status: response.status }
}

/**
 * Confirms a subscription from the link's token, choosing the language the
 * mailings come in; returns true when the token was accepted.
 */
export const confirmSubscription = async ({
  locale,
  token,
}: {
  locale: string
  token: string
}): Promise<boolean> => {
  const response = await fetch(
    `${api()}/${SUBSCRIBERS_SLUG}/confirm-subscription`,
    json({ locale, token }),
  )
  return response.ok
}

/**
 * Unsubscribe from one tag, or from everything, by the link's token. The
 * endpoint answers 200 for everything by design, so nothing is reported.
 */
export const unsubscribe = async ({
  token,
  tag,
}: {
  token: string
  tag?: null | string
}): Promise<void> => {
  await fetch(
    `${api()}/${SUBSCRIBERS_SLUG}/unsubscribe`,
    json({ token, tag: tag ?? undefined }),
  )
}

/**
 * The tags offered on the preference center: subscribable, by title, in
 * the page's language. `tags` is the collection subscriptions point at,
 * where the site renamed it (the module's `tags` option). Throws where
 * the server did not answer well, so a query keeps what it shows.
 */
export const subscribableTags = ({
  locale,
  tags = DEFAULT_TAGS_SLUG,
}: {
  locale: string
  tags?: string
}): Promise<SubscriptionTag[]> =>
  answered(
    docsOf<SubscriptionTag>(
      `/${tags}?${new URLSearchParams({
        depth: '0',
        limit: '0',
        locale,
        sort: 'title',
        'where[newsletter.subscribable][equals]': 'true',
      })}`,
    ),
  )

/** One tag of a signed-in member's consent record. */
export type HeldSubscription = {
  status: 'pending' | 'subscribed' | 'unsubscribed'
  tag: number | string
}

/**
 * The signed-in member's consent record, each tag's id and status.
 * Throws where the server did not answer well, so a query keeps what it
 * shows.
 */
export const heldSubscriptions = async (): Promise<HeldSubscription[]> =>
  (
    await answered(
      read<{ subscriptions: HeldSubscription[] }>(
        `/${SUBSCRIBERS_SLUG}/preferences`,
      ),
    )
  ).subscriptions

/**
 * Save a signed-in member's selection: the tags to hold, by slug. A
 * tag newly chosen starts double opt-in like the public form; one the
 * do-not-mail list blocks comes back in `blockedTags`.
 */
export const savePreferences = async ({
  locale,
  tags,
}: {
  /** The page's language, recorded with a new subscription. */
  locale?: string
  tags: readonly string[]
}): Promise<{ blockedTags: string[]; ok: boolean; skippedTags: string[] }> => {
  const saved = await send<{ blockedTags?: string[]; skippedTags?: string[] }>(
    `/${SUBSCRIBERS_SLUG}/preferences`,
    'POST',
    { locale, tags },
  )
  return saved.ok
    ? {
        blockedTags: saved.result?.blockedTags ?? [],
        ok: true,
        skippedTags: saved.result?.skippedTags ?? [],
      }
    : { blockedTags: [], ok: false, skippedTags: [] }
}

import {
  requireFetchResult,
  getApiRoute,
  fetchDocuments,
  fetchJson,
  postJson,
} from '@pravahaone/shared'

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
 * address's standing. It refuses only a failed captcha (`403`) and, with the
 * plugin's `requireAccount`, a visitor (`401`), and then nothing was written
 * and no mail sent. Throws only when the request itself fails.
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
    `${getApiRoute()}/${SUBSCRIBERS_SLUG}/subscribe`,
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
    `${getApiRoute()}/${SUBSCRIBERS_SLUG}/confirm-subscription`,
    json({ locale, token }),
  )
  return response.ok
}

/**
 * Unsubscribes from one tag, or from every tag, by the link's token. The
 * endpoint answers `200` for every token, known or not, so the answer says
 * nothing of the address; any other answer means the request did not reach
 * it, and throws, since nothing changed.
 */
export const unsubscribe = async ({
  token,
  tag,
}: {
  token: string
  tag?: null | string
}): Promise<void> => {
  const response = await fetch(
    `${getApiRoute()}/${SUBSCRIBERS_SLUG}/unsubscribe`,
    json({ token, tag: tag ?? undefined }),
  )
  if (!response.ok) {
    throw new Error(`The unsubscribe request was answered ${response.status}.`)
  }
}

/**
 * Fetches the tags offered on the preference center: subscribable, by title,
 * in the page's language. `tags` is the collection subscriptions point at,
 * where the app renamed it (the plugin's `slugMap.tags` option). Throws where
 * the server answers with an error, so a query keeps what it shows.
 */
export const fetchSubscribableTags = ({
  locale,
  tags = DEFAULT_TAGS_SLUG,
}: {
  locale: string
  tags?: string
}): Promise<SubscriptionTag[]> =>
  requireFetchResult(
    fetchDocuments<SubscriptionTag>(
      `/${tags}?${new URLSearchParams({
        depth: '0',
        limit: '0',
        locale,
        sort: 'title',
        'where[newsletter.subscribable][equals]': 'true',
      })}`,
    ),
  )

/** One tag of a signed-in member's subscriptions. */
export type HeldSubscription = {
  status: 'pending' | 'subscribed' | 'unsubscribed'
  tag: number | string
}

/**
 * Fetches the signed-in member's subscriptions, each tag's id and status.
 * Throws where the server answers with an error, so a query keeps what it
 * shows.
 */
export const fetchHeldSubscriptions = async (): Promise<HeldSubscription[]> =>
  (
    await requireFetchResult(
      fetchJson<{ subscriptions: HeldSubscription[] }>(
        `/${SUBSCRIBERS_SLUG}/preferences`,
      ),
    )
  ).subscriptions

/**
 * Saves a signed-in member's choice: the tags to hold, by slug. A newly
 * chosen tag starts a double opt-in like the public form; one that may not be
 * added comes back in `blockedTags`, and one asked for again within the hour
 * in `skippedTags`.
 */
export const savePreferences = async ({
  locale,
  tags,
}: {
  /** The page's language, recorded with a new subscription. */
  locale?: string
  tags: readonly string[]
}): Promise<{ blockedTags: string[]; ok: boolean; skippedTags: string[] }> => {
  const saved = await postJson<{
    blockedTags?: string[]
    skippedTags?: string[]
  }>(`/${SUBSCRIBERS_SLUG}/preferences`, 'POST', { locale, tags })
  return saved.ok
    ? {
        blockedTags: saved.result?.blockedTags ?? [],
        ok: true,
        skippedTags: saved.result?.skippedTags ?? [],
      }
    : { blockedTags: [], ok: false, skippedTags: [] }
}

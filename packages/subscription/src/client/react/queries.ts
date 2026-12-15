'use client'

import { useQuery } from '@tanstack/react-query'

import {
  fetchHeldSubscriptions,
  fetchSubscribableTags,
} from '../../api/subscriptions'
import { DEFAULT_TAGS_SLUG, SUBSCRIBERS_SLUG } from '../../slugs'

/**
 * Returns the query of the tags a member may subscribe to, by title, in the
 * page's language; `tags` names the collection where the app renamed it.
 */
export const useSubscribableTags = (args: { locale: string; tags?: string }) =>
  useQuery({
    queryFn: () => fetchSubscribableTags(args),
    queryKey: [
      `/${args.tags ?? DEFAULT_TAGS_SLUG}`,
      'subscribable',
      args.locale,
    ],
  })

/**
 * The query key of the signed-in member's subscriptions, for a save to
 * refresh.
 */
export const HELD_SUBSCRIPTIONS_KEY = [`/${SUBSCRIBERS_SLUG}/preferences`]

/**
 * Returns the query of the signed-in member's subscriptions: each tag's id
 * and status.
 */
export const useHeldSubscriptions = () =>
  useQuery({
    queryFn: fetchHeldSubscriptions,
    queryKey: HELD_SUBSCRIPTIONS_KEY,
  })

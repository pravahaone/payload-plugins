'use client'

import { useQuery } from '@tanstack/react-query'

import { heldSubscriptions, subscribableTags } from '../../api/subscriptions'
import { DEFAULT_TAGS_SLUG, SUBSCRIBERS_SLUG } from '../../slugs'

/**
 * The tags a member may subscribe to, by title, in the page's language;
 * `tags` names the collection where the site renamed it.
 */
export const useSubscribableTags = (args: { locale: string; tags?: string }) =>
  useQuery({
    queryFn: () => subscribableTags(args),
    queryKey: [
      `/${args.tags ?? DEFAULT_TAGS_SLUG}`,
      'subscribable',
      args.locale,
    ],
  })

/** The query key of the signed-in member's consent record, for a save to refresh. */
export const HELD_SUBSCRIPTIONS_KEY = [`/${SUBSCRIBERS_SLUG}/preferences`]

/** The signed-in member's consent record: each tag's id and status. */
export const useHeldSubscriptions = () =>
  useQuery({ queryFn: heldSubscriptions, queryKey: HELD_SUBSCRIPTIONS_KEY })

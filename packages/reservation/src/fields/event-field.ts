import type { RelationshipField } from 'payload'

import { EVENTS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * The `event` field the plugin adds to posts: the event a report is about or a
 * story looks forward to. The relationship is on the post, so an event nobody
 * writes about carries nothing, and the event's page lists the posts that name
 * it.
 */
export const eventField = (): RelationshipField => ({
  name: 'event',
  type: 'relationship',
  admin: {
    description: tr('reservation:eventField.description'),
    position: 'sidebar',
  },
  relationTo: EVENTS_SLUG,
})

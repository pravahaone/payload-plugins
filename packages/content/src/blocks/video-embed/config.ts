import type { Block, TextFieldSingleValidation } from 'payload'

import { slugOf, type ContentSlugs } from '../../slugs'
import { tr } from '../../translations/labels'
import { embedOf } from './embed'

/** The address is one a player is known for; the block refuses the rest, since it cannot draw them. */
const knownPlayer: TextFieldSingleValidation = (value, { req }) =>
  !value || embedOf(value)
    ? true
    : req.t('content:blocks.videoUnknown' as never)

/**
 * A video from a player elsewhere, gated by the visitor's click: nothing of
 * the player loads until then, since an embed sets cookies before playback,
 * and when it loads it is the player's no-tracking address. The poster is
 * what stands in for it; without one, a plain control.
 */
export const videoEmbedBlock = (slugs: ContentSlugs): Block => ({
  slug: 'videoEmbed',
  interfaceName: 'VideoEmbedBlock',
  labels: {
    plural: tr('content:blocks.videos'),
    singular: tr('content:blocks.video'),
  },
  fields: [
    {
      name: 'url',
      type: 'text',
      admin: { description: tr('content:blocks.videoUrlDescription') },
      label: tr('content:blocks.videoUrl'),
      required: true,
      validate: knownPlayer,
    },
    {
      name: 'title',
      type: 'text',
      admin: { description: tr('content:blocks.videoTitleDescription') },
      label: tr('content:blocks.videoTitle'),
      localized: true,
      required: true,
    },
    {
      name: 'poster',
      type: 'upload',
      admin: { description: tr('content:blocks.videoPosterDescription') },
      label: tr('content:blocks.videoPoster'),
      relationTo: slugOf(slugs, 'media'),
    },
  ],
})

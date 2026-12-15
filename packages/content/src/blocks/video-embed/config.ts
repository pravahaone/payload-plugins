import type { Block, TextFieldSingleValidation } from 'payload'

import { getSlug, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'
import { parseEmbedUrl } from './embed'

/**
 * Validates that the URL is one of a known player; the block refuses the
 * rest, since it cannot draw them.
 */
const validateEmbedUrl: TextFieldSingleValidation = (value, { req }) =>
  !value || parseEmbedUrl(value)
    ? true
    : req.t('content:blocks.videoUnknown' as never)

/**
 * Builds the video embed block: a video from YouTube or Vimeo, loaded only
 * when the visitor clicks, since an embed sets cookies before playback,
 * and then from the player's no-tracking address. The poster stands in for
 * it until then; without one, a plain control.
 */
export const videoEmbedBlock = (slugs: ContentSlugMap): Block => ({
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
      validate: validateEmbedUrl,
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
      relationTo: getSlug(slugs, 'media'),
    },
  ],
})

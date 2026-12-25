import { describe, expect, it } from 'vitest'

import { parseEmbedUrl } from '../src/blocks/video-embed/embed'
import { CONTENT_BLOCKS } from '../src/plugin'

describe('the content blocks an editor types beyond a paragraph', () => {
  it('are offered in a page’s layout and inside a post', () => {
    for (const slug of ['cta', 'quote', 'gallery', 'videoEmbed', 'documents']) {
      const registration = CONTENT_BLOCKS.find(
        ({ block }) => block.slug === slug,
      )
      expect(registration?.sets, slug).toEqual(['page', 'post'])
    }
  })
})

describe('a video embed', () => {
  it('answers the no-tracking player for a YouTube or Vimeo address, and nothing else', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'youtube.com/watch?feature=share&v=dQw4w9WgXcQ',
    ]) {
      expect(parseEmbedUrl(url), url).toEqual({
        player: 'youtube',
        src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0',
      })
    }
    expect(parseEmbedUrl('https://vimeo.com/76979871')).toEqual({
      player: 'vimeo',
      src: 'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1',
    })
    expect(parseEmbedUrl('https://example.org/video.mp4')).toBeUndefined()
    expect(parseEmbedUrl('https://www.youtube.com/')).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'

import {
  resolveEmailTheme,
  renderEmail,
  RichText,
} from '@pravahaone/payload-messaging/email'

import { contentEmailBlocks } from '../src/email/blocks'

const site = { locale: 'en', name: 'Site', url: 'https://example.com' }
const theme = resolveEmailTheme()

const image = {
  alt: 'The hall',
  filename: 'hall.jpg',
  height: 900,
  mimeType: 'image/jpeg',
  variants: {
    large: {
      height: 900,
      url: '/api/media/file/hall-1400.jpg',
      width: 1400,
    },
  },
  url: '/api/media/file/hall.jpg',
  width: 1400,
}
const file = {
  alt: null,
  filename: 'minutes.pdf',
  height: null,
  mimeType: 'application/pdf',
  url: '/api/media/file/minutes.pdf',
  width: null,
}

const root = (node: object) => ({ root: { children: [node], type: 'root' } })

const html = async (content: object) =>
  (
    await renderEmail(
      <RichText
        blocks={contentEmailBlocks}
        content={content}
        site={site}
        theme={theme}
      />,
    )
  ).html

/**
 * The upload as a media block draws it, without the `div` every block is
 * set in, and as rich text draws it.
 */
const both = async (upload: object) => ({
  block: (
    await html(
      root({
        fields: { blockType: 'mediaBlock', media: upload },
        type: 'block',
      }),
    )
  ).replace(/<!--\$--><div>(.*)<\/div><!--\/\$-->/s, '<!--$-->$1<!--/$-->'),
  node: await html(
    root({ fields: {}, relationTo: 'media', type: 'upload', value: upload }),
  ),
})

describe('an upload in a mail', () => {
  it('is the same image in a media block as in rich text', async () => {
    const { block, node } = await both(image)
    expect(block).toBe(node)
    expect(block).toContain(
      '<img alt="The hall" height="345" src="https://example.com/api/media/file/hall-1400.jpg"',
    )
    expect(block).toContain('width="536"/>')
  })

  it('is the same link to a file in a media block as in rich text', async () => {
    const { block, node } = await both(file)
    expect(block).toContain(
      '<a href="https://example.com/api/media/file/minutes.pdf" style="color:#0369da;text-decoration-line:none;text-decoration:underline" target="_blank">minutes.pdf</a>',
    )
    expect(block).toBe(node)
  })
})

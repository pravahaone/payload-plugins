import { describe, expect, it } from 'vitest'

import { EmailUpload, resolveEmailTheme, renderEmail } from '../src/email'

const site = { locale: 'en', name: 'Site', url: 'https://example.com' }
const theme = resolveEmailTheme()

const image = {
  alt: 'Upload alt',
  height: 900,
  mimeType: 'image/jpeg',
  variants: {
    large: { height: 900, url: '/api/media/file/hall-1400.jpg', width: 1400 },
  },
  url: '/api/media/file/hall.jpg',
  width: 1400,
}

const draw = async (upload: unknown, alt?: string) =>
  (
    await renderEmail(
      <EmailUpload alt={alt} site={site} theme={theme} upload={upload} />,
    )
  ).html

describe('EmailUpload', () => {
  it('draws an image sized to the card, described by the upload', async () => {
    expect(await draw(image)).toContain(
      '<img alt="Upload alt" height="345" src="https://example.com/api/media/file/hall-1400.jpg" style="display:block;outline:none;border:none;text-decoration:none;border-radius:8px;height:auto;margin:0 0 16px;max-width:100%" width="536"/>',
    )
  })

  it('takes the description given where the image is placed over the upload’s', async () => {
    expect(await draw(image, 'Node alt')).toContain('alt="Node alt"')
    expect(await draw(image, '')).toContain('alt="Upload alt"')
    expect(await draw({ ...image, alt: null })).toContain('alt=""')
  })

  it('draws a file as a link by its name', async () => {
    expect(
      await draw({
        filename: 'minutes.pdf',
        mimeType: 'application/pdf',
        url: '/api/media/file/minutes.pdf',
      }),
    ).toContain(
      '<a href="https://example.com/api/media/file/minutes.pdf" style="color:#0369da;text-decoration-line:none;text-decoration:underline" target="_blank">minutes.pdf</a>',
    )
  })

  it('draws nothing for an upload that is not populated or has no URL', async () => {
    for (const upload of ['01J0000000000000000000000', null, { url: null }]) {
      const html = await draw(upload)
      expect(html).not.toContain('<img')
      expect(html).not.toContain('<a')
    }
  })
})

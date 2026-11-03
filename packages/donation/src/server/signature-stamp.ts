import sharp from 'sharp'

import { STAMP_HEIGHT, STAMP_WIDTH } from '../lib/signature-stamp-dimensions'

/**
 * The signature stamp: the organization's signature image, the signatory's
 * name and title, and the letter's verification code composited into one
 * PNG per request. The signature never reaches the browser as a
 * bare file, which anyone could lift onto another document; the only
 * image that can be saved carries someone's code, visibly wrong anywhere
 * else. Tamper evidence, not prevention: the code is also printed as
 * text beside the image, and the verification page is the backstop.
 *
 * The dimensions live in `lib/signature-stamp-dimensions.ts`, which
 * imports no `sharp`, so the PDF layout in the browser reads the aspect
 * ratio without this server-only module.
 */

const SIGNATURE_MAX_HEIGHT = 90
const SIGNATURE_MAX_WIDTH = STAMP_WIDTH - 32

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

export const renderSignatureStamp = async ({
  code,
  signatoryName,
  signatoryTitle,
  signatureBuffer,
}: {
  code: string
  signatoryName: null | string
  signatoryTitle: null | string
  // Empty buffer is a valid input, not an error: the org may not have
  // uploaded a signature yet, or the fetch in `signatureStampEndpoint`
  // may have failed. The stamp still renders, just without an image.
  signatureBuffer: Buffer
}): Promise<Buffer> => {
  const composites: Array<{ input: Buffer; left: number; top: number }> = []

  if (signatureBuffer.length > 0) {
    try {
      const resizedSignature = await sharp(signatureBuffer)
        .resize({
          fit: 'inside',
          height: SIGNATURE_MAX_HEIGHT,
          width: SIGNATURE_MAX_WIDTH,
        })
        .png()
        .toBuffer()

      const { width: signatureWidth = SIGNATURE_MAX_WIDTH } =
        await sharp(resizedSignature).metadata()

      composites.push({
        input: resizedSignature,
        left: Math.max(0, Math.round((STAMP_WIDTH - signatureWidth) / 2)),
        top: 8,
      })
    } catch {
      // A corrupt or unreadable signature upload shouldn't take down
      // letter generation for every donor: render the text-only stamp.
    }
  }

  const nameLine = signatoryName ? escapeXml(signatoryName) : null
  const titleLine = signatoryTitle ? escapeXml(signatoryTitle) : null

  const textSvg = `<svg width="${STAMP_WIDTH}" height="${STAMP_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <style>
      .name { font: 600 16px sans-serif; fill: #111827; }
      .title { font: 400 13px sans-serif; fill: #4b5563; }
      .code { font: 400 11px monospace; fill: #6b7280; }
    </style>
    <line x1="16" y1="${SIGNATURE_MAX_HEIGHT + 16}" x2="${STAMP_WIDTH - 16}" y2="${SIGNATURE_MAX_HEIGHT + 16}" stroke="#d1d5db" stroke-width="1" />
    ${nameLine ? `<text x="${STAMP_WIDTH / 2}" y="${SIGNATURE_MAX_HEIGHT + 38}" text-anchor="middle" class="name">${nameLine}</text>` : ''}
    ${titleLine ? `<text x="${STAMP_WIDTH / 2}" y="${SIGNATURE_MAX_HEIGHT + 58}" text-anchor="middle" class="title">${titleLine}</text>` : ''}
    <text x="${STAMP_WIDTH / 2}" y="${STAMP_HEIGHT - 12}" text-anchor="middle" class="code">${escapeXml(code)}</text>
  </svg>`

  composites.push({ input: Buffer.from(textSvg), left: 0, top: 0 })

  return sharp({
    // Transparency is `channels: 4` with a transparent background; sharp's
    // `create` has no `alpha` key of its own.
    create: {
      background: { alpha: 0, b: 255, g: 255, r: 255 },
      channels: 4,
      height: STAMP_HEIGHT,
      width: STAMP_WIDTH,
    },
  })
    .composite(composites)
    .png()
    .toBuffer()
}

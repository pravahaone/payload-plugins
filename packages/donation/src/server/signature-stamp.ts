import sharp from 'sharp'

import { STAMP_HEIGHT, STAMP_WIDTH } from '../lib/signature-stamp-dimensions'

const SIGNATURE_MAX_HEIGHT = 90
const SIGNATURE_MAX_WIDTH = STAMP_WIDTH - 32

// The stamp is a picture drawn on the server, printed on a letter: its
// inks are its own, with no theme to take a token from.
const STAMP_NAME = '#111827' // color: the stamp's ink, not the app's
const STAMP_TITLE = '#4b5563' // color: the stamp's ink, not the app's
const STAMP_CODE = '#6b7280' // color: the stamp's ink, not the app's
const STAMP_RULE = '#d1d5db' // color: the stamp's ink, not the app's

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

/**
 * Returns the signature stamp as a PNG: the signature image, the signatory's
 * name and title, and the letter's verification code drawn as one image per
 * request. The signature never reaches the browser as a file of its own that
 * could be put on another document; the code on the stamp, also printed as
 * text, ties each copy to one letter.
 */
export const renderSignatureStamp = async ({
  code,
  signatoryName,
  signatoryTitle,
  signatureBuffer,
}: {
  code: string
  signatoryName: null | string
  signatoryTitle: null | string
  // An empty buffer draws the stamp without a signature: none is on file,
  // or reading it failed.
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
      // An unreadable signature image draws the stamp without it, rather
      // than failing every letter.
    }
  }

  const nameLine = signatoryName ? escapeXml(signatoryName) : null
  const titleLine = signatoryTitle ? escapeXml(signatoryTitle) : null

  const textSvg = `<svg width="${STAMP_WIDTH}" height="${STAMP_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <style>
      .name { font: 600 16px sans-serif; fill: ${STAMP_NAME}; }
      .title { font: 400 13px sans-serif; fill: ${STAMP_TITLE}; }
      .code { font: 400 11px monospace; fill: ${STAMP_CODE}; }
    </style>
    <line x1="16" y1="${SIGNATURE_MAX_HEIGHT + 16}" x2="${STAMP_WIDTH - 16}" y2="${SIGNATURE_MAX_HEIGHT + 16}" stroke="${STAMP_RULE}" stroke-width="1" />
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

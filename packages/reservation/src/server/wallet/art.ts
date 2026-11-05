import sharp from 'sharp'

import type { WalletOptions } from '../../options'

/** A PNG file of a pass, by the name the wallet looks for. */
export type PassImages = Record<string, Buffer>

/**
 * Apple's sizes, in points at 1x: the icon is square, the logo fits a
 * 160 by 50 box beside the organization's name. Each is drawn at 1x, 2x
 * and 3x.
 */
const ICON_POINTS = 29
const LOGO_BOX = { height: 50, width: 160 }
const SCALES = [1, 2, 3] as const

/** Google's logo: a square it masks to a circle, 660 pixels across. */
export const GOOGLE_LOGO_PIXELS = 660

const suffix = (scale: number) => (scale === 1 ? '' : `@${scale}x`)

/**
 * The square icon drawn `pixels` across: the site's art (`icon`,
 * else `logo`) contained in the square on a clear ground, or a square of
 * `fill` when it has none.
 */
export const walletIcon = async (
  wallet: WalletOptions,
  pixels: number,
  fill: string,
): Promise<Buffer> => {
  const source = wallet.icon ?? wallet.logo
  if (!source) {
    const square = `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}"><rect width="100%" height="100%" fill="${fill}"/></svg>`
    return sharp(Buffer.from(square)).png().toBuffer()
  }
  return sharp(source, { density: 300 })
    .resize({
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      fit: 'contain',
      height: pixels,
      width: pixels,
    })
    .png()
    .toBuffer()
}

/**
 * The images of an Apple pass: the icon, required, and the logo when the
 * site has one, each at the three scales.
 */
export const applePassImages = async (
  wallet: WalletOptions,
  fill: string,
): Promise<PassImages> => {
  const images: PassImages = {}
  for (const scale of SCALES) {
    images[`icon${suffix(scale)}.png`] = await walletIcon(
      wallet,
      ICON_POINTS * scale,
      fill,
    )
    if (wallet.logo) {
      images[`logo${suffix(scale)}.png`] = await sharp(wallet.logo, {
        density: 300,
      })
        .resize({
          fit: 'inside',
          height: LOGO_BOX.height * scale,
          width: LOGO_BOX.width * scale,
        })
        .png()
        .toBuffer()
    }
  }
  return images
}

/**
 * A badge's PNG for mail, which drops SVG: drawn at three times its size,
 * for a screen of three device pixels to the CSS pixel.
 */
export const badgePng = (badge: { svg: string }): Promise<Buffer> =>
  sharp(Buffer.from(badge.svg), { density: 72 * 3 })
    .png()
    .toBuffer()

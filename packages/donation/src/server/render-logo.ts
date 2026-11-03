import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

/** The logo's height in pixels, well above its size on the letter. */
const RASTER_HEIGHT_PX = 240

/**
 * Returns the app's SVG logo rasterized to a PNG for the letterhead, with the
 * PNG's width and height, since a logo may have any aspect ratio.
 * `@react-pdf/renderer`'s `Image` draws PNG and JPEG, not SVG.
 */
export const renderBrandLogo = async (
  /** The path of the app's SVG logo, the `letter.logo` option. */
  svgPath: string,
): Promise<{
  height: number
  png: Buffer
  width: number
}> => {
  const svgBuffer = await readFile(svgPath)

  const png = await sharp(svgBuffer)
    .resize({ height: RASTER_HEIGHT_PX })
    .png()
    .toBuffer()

  const metadata = await sharp(png).metadata()

  return {
    height: metadata.height ?? RASTER_HEIGHT_PX,
    png,
    width: metadata.width ?? RASTER_HEIGHT_PX,
  }
}

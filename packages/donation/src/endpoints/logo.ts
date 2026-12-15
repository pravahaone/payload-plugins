import type { Endpoint } from 'payload'

import { renderBrandLogo } from '../server/render-logo'

/** The path the letter's renderer, in the browser, fetches the logo from. */
const LOGO_PATH = '/donation-letters/logo'

/**
 * The `GET /api/donation-letters/logo` endpoint, which answers the app's logo
 * rasterized for the letter, as a PNG data URL with its size.
 * Public and cacheable: the logo is the app's, not the donor's. The server
 * rasterizes it, once per process, because `@react-pdf/renderer`'s `<Image>`
 * cannot draw an SVG.
 */
export const createLogoEndpoint = (svgPath: string): Endpoint => {
  // Drawn once per process; a drawing that failed is tried again.
  let drawn: ReturnType<typeof renderBrandLogo> | undefined
  return {
    handler: async () => {
      drawn ??= renderBrandLogo(svgPath).catch((error: unknown) => {
        drawn = undefined
        throw error
      })
      const { height, png, width } = await drawn
      // answer: the app's logo as an image, and its size
      return Response.json(
        {
          dataUrl: `data:image/png;base64,${png.toString('base64')}`,
          height,
          width,
        },
        {
          // `s-maxage` lets a shared cache (a CDN) keep it too.
          headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=3600' },
        },
      )
    },
    method: 'get',
    path: LOGO_PATH,
  }
}

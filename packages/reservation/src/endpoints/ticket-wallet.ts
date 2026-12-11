import { APIError, type Endpoint } from 'payload'

import { siteEmailContext } from '@pravahaone/payload-messaging/server'
import { defaultLocaleOf } from '@pravahaone/shared/payload'

import { WALLETS } from '../lib/routes'
import { reservationOptions } from '../options'
import { ticketForWallet } from '../server/wallet/access'
import { applePass, PKPASS_TYPE } from '../server/wallet/apple'
import {
  applePassImages,
  badgePng,
  GOOGLE_LOGO_PIXELS,
  walletIcon,
} from '../server/wallet/art'
import { walletBadge } from '../server/wallet/badges'
import { ticketPass } from '../server/wallet/content'
import { googleSaveUrl } from '../server/wallet/google'

/**
 * The path Google fetches the pass's logo from: `GET
 * /api/registrations/wallet/icon`.
 */
const WALLET_ICON_PATH = '/api/registrations/wallet/icon'

/** A day, and a shared cache (a CDN) may keep it too. */
const PUBLIC_IMAGE_CACHE = 'public, max-age=86400, s-maxage=86400'

/**
 * A drawing kept per process, by what it is drawn from; one that failed is
 * drawn again on the next request.
 */
const keptDrawings = <K>() => {
  const drawn = new Map<K, Promise<Buffer>>()
  return (key: K, draw: () => Promise<Buffer>): Promise<Buffer> => {
    let png = drawn.get(key)
    if (!png) {
      png = draw().catch((error: unknown) => {
        drawn.delete(key)
        throw error
      })
      drawn.set(key, png)
    }
    return png
  }
}

/** The icon by its fill, which follows the site's colors. */
const iconDrawing = keptDrawings<string>()

/** A badge's PNG by the badge, one of the fixed set `walletBadge` gives. */
const badgeDrawing = keptDrawings<ReturnType<typeof walletBadge>>()

/**
 * `GET /api/registrations/ticket/:code/wallet/apple`: the ticket as a signed
 * `.pkpass`, which an iPhone opens into Wallet. Built on each request and
 * never stored. For whoever may open the ticket (`ticketForWallet`), while
 * it holds a place; anything else is a 404, as is a site without
 * Apple Wallet's settings.
 */
export const appleWalletEndpoint: Endpoint = {
  method: 'get',
  path: '/ticket/:code/wallet/apple',
  handler: async (req) => {
    const { wallet } = reservationOptions(req.payload)
    const code = (req.routeParams?.code as string | undefined) ?? ''
    const registration = wallet.apple ? await ticketForWallet(req, code) : null
    // server-string: a link followed in a browser, whose answer no page reads
    if (!wallet.apple || !registration) throw new APIError('No such pass.', 404)
    const pass = await ticketPass({ payload: req.payload, req, registration })
    const images = await applePassImages(wallet, pass.colors.foreground)
    return new Response(new Uint8Array(applePass(pass, wallet.apple, images)), {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': `attachment; filename="${pass.code}.pkpass"`,
        'Content-Type': PKPASS_TYPE,
      },
    })
  },
}

/**
 * The `GET /api/registrations/ticket/:code/wallet/google` endpoint: a redirect
 * to Google's save page with the ticket signed into its link, made on each
 * request so an email carries a short link and the pass is current. Allowed as
 * for Apple's.
 */
export const googleWalletEndpoint: Endpoint = {
  method: 'get',
  path: '/ticket/:code/wallet/google',
  handler: async (req) => {
    const { wallet } = reservationOptions(req.payload)
    const code = (req.routeParams?.code as string | undefined) ?? ''
    const registration = wallet.google ? await ticketForWallet(req, code) : null
    if (!wallet.google || !registration) {
      // server-string: a link followed in a browser, whose answer no page reads
      throw new APIError('No such pass.', 404)
    }
    const pass = await ticketPass({ payload: req.payload, req, registration })
    const site = req.payload.config.serverURL
    const location = await googleSaveUrl(pass, wallet.google, {
      // Google fetches the logo itself, so only from a public HTTPS server.
      ...(site.startsWith('https://')
        ? { logoUrl: `${site}${WALLET_ICON_PATH}` }
        : {}),
      origin: new URL(site).origin,
      secret: req.payload.secret,
    })
    return new Response(null, {
      headers: { 'Cache-Control': 'private, no-store', Location: location },
      status: 302,
    })
  },
}

/**
 * `GET /api/registrations/wallet/icon`: the site's square art as the PNG
 * Google shows as a pass's logo, fetched by Google with no session. Public:
 * it is the site's own mark, drawn once per process. A 404 without Google
 * Wallet's settings.
 */
export const walletIconEndpoint: Endpoint = {
  method: 'get',
  path: '/wallet/icon',
  handler: async (req) => {
    const { wallet } = reservationOptions(req.payload)
    // server-string: an image Google fetches, whose answer no page reads
    if (!wallet.google) throw new APIError('No wallet is offered.', 404)
    const { theme } = await siteEmailContext(
      req.payload,
      defaultLocaleOf(req.payload),
    )
    const png = await iconDrawing(theme.colors.ink, () =>
      walletIcon(wallet, GOOGLE_LOGO_PIXELS, theme.colors.ink),
    )
    return new Response(new Uint8Array(png), {
      headers: {
        'Cache-Control': PUBLIC_IMAGE_CACHE,
        'Content-Type': 'image/png',
      },
    })
  },
}

/**
 * `GET /api/registrations/wallet/badge/:wallet?locale=&format=`: a wallet's own
 * "Add to" badge in a language (`walletBadge`), SVG for the ticket's page
 * and PNG for a message, drawn once per process. Public: the wallets' art,
 * nothing about any ticket. The SVG is served unable to run or load anything, whoever opens
 * it.
 */
export const walletBadgeEndpoint: Endpoint = {
  method: 'get',
  path: '/wallet/badge/:wallet',
  handler: async (req) => {
    const which = WALLETS.find((wallet) => wallet === req.routeParams?.wallet)
    if (!which) {
      // server-string: an image a page or a message shows, whose answer no page reads
      throw new APIError('No such badge.', 404)
    }
    const badge = walletBadge(which, req.searchParams?.get('locale') ?? '')
    if (req.searchParams?.get('format') === 'png') {
      const png = await badgeDrawing(badge, () => badgePng(badge))
      return new Response(new Uint8Array(png), {
        headers: {
          'Cache-Control': PUBLIC_IMAGE_CACHE,
          'Content-Type': 'image/png',
        },
      })
    }
    return new Response(badge.svg, {
      headers: {
        'Cache-Control': PUBLIC_IMAGE_CACHE,
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'",
        'Content-Type': 'image/svg+xml',
      },
    })
  },
}

import { APIError, type Endpoint } from 'payload'

import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'
import { getDefaultLocale } from '@pravahaone/shared/payload'

import { WALLETS } from '../lib/routes'
import { getReservationOptions } from '../options'
import { getWalletTicket } from '../server/wallet/access'
import { buildApplePass, PKPASS_TYPE } from '../server/wallet/apple'
import { getWalletBadge } from '../server/wallet/badges'
import { buildGoogleSaveUrl } from '../server/wallet/google'
import { buildTicketPass } from '../server/wallet/ticket-pass'
import {
  renderApplePassImages,
  renderBadgePng,
  GOOGLE_LOGO_PIXELS,
  renderWalletIcon,
} from '../server/wallet/wallet-images'

/**
 * The path Google fetches the pass's logo from: `GET
 * /api/registrations/wallet/icon`.
 */
const WALLET_ICON_PATH = '/api/registrations/wallet/icon'

/** The `Cache-Control` of a public image: a day, shared caches included. */
const PUBLIC_IMAGE_CACHE = 'public, max-age=86400, s-maxage=86400'

/**
 * Returns a per-process cache of rendered images, keyed by what each is drawn
 * from; one that failed is drawn again on the next request.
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

/** The icon by its fill color, which follows the app's colors. */
const iconDrawing = keptDrawings<string>()

/** A badge's PNG by the badge, one of the fixed set `getWalletBadge` gives. */
const badgeDrawing = keptDrawings<ReturnType<typeof getWalletBadge>>()

/**
 * The `GET /api/registrations/ticket/:code/wallet/apple` endpoint: the ticket
 * as a signed `.pkpass`, which an iPhone opens into Wallet, built on each
 * request and never stored. For whoever may open the ticket (`getWalletTicket`)
 * while it holds a place; anything else answers 404, as does an app without
 * Apple Wallet settings.
 */
export const appleWalletEndpoint: Endpoint = {
  method: 'get',
  path: '/ticket/:code/wallet/apple',
  handler: async (req) => {
    const { wallet } = getReservationOptions(req.payload)
    const code = (req.routeParams?.code as string | undefined) ?? ''
    const registration = wallet.apple ? await getWalletTicket(req, code) : null
    // server-string: a link followed in a browser, whose answer no page reads
    if (!wallet.apple || !registration) throw new APIError('No such pass.', 404)
    const pass = await buildTicketPass({
      payload: req.payload,
      req,
      registration,
    })
    const images = await renderApplePassImages(wallet, pass.colors.foreground)
    return new Response(
      new Uint8Array(buildApplePass(pass, wallet.apple, images)),
      {
        headers: {
          'Cache-Control': 'private, no-store',
          'Content-Disposition': `attachment; filename="${pass.code}.pkpass"`,
          'Content-Type': PKPASS_TYPE,
        },
      },
    )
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
    const { wallet } = getReservationOptions(req.payload)
    const code = (req.routeParams?.code as string | undefined) ?? ''
    const registration = wallet.google ? await getWalletTicket(req, code) : null
    if (!wallet.google || !registration) {
      // server-string: a link followed in a browser, whose answer no page reads
      throw new APIError('No such pass.', 404)
    }
    const pass = await buildTicketPass({
      payload: req.payload,
      req,
      registration,
    })
    const site = req.payload.config.serverURL
    const location = await buildGoogleSaveUrl(pass, wallet.google, {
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
 * The `GET /api/registrations/wallet/icon` endpoint: the app's square icon as
 * the PNG Google shows as a pass's logo, fetched by Google with no session.
 * Public, and drawn once per process; 404 without Google Wallet settings.
 */
export const walletIconEndpoint: Endpoint = {
  method: 'get',
  path: '/wallet/icon',
  handler: async (req) => {
    const { wallet } = getReservationOptions(req.payload)
    // server-string: an image Google fetches, whose answer no page reads
    if (!wallet.google) throw new APIError('No wallet is offered.', 404)
    const { theme } = await buildSiteEmailContext(
      req.payload,
      getDefaultLocale(req.payload),
    )
    const png = await iconDrawing(theme.colors.ink, () =>
      renderWalletIcon(wallet, GOOGLE_LOGO_PIXELS, theme.colors.ink),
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
 * The `GET /api/registrations/wallet/badge/:wallet?locale=&format=` endpoint: a
 * wallet's own "Add to" badge in a language (`getWalletBadge`), SVG for the
 * ticket's page and PNG for an email, drawn once per process. Public, as it
 * holds nothing about any ticket. The SVG is served so that it cannot run or
 * load anything.
 */
export const walletBadgeEndpoint: Endpoint = {
  method: 'get',
  path: '/wallet/badge/:wallet',
  handler: async (req) => {
    const which = WALLETS.find((wallet) => wallet === req.routeParams?.wallet)
    if (!which) {
      // server-string: an image a page or an email shows; no page reads it
      throw new APIError('No such badge.', 404)
    }
    const badge = getWalletBadge(which, req.searchParams?.get('locale') ?? '')
    if (req.searchParams?.get('format') === 'png') {
      const png = await badgeDrawing(badge, () => renderBadgePng(badge))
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

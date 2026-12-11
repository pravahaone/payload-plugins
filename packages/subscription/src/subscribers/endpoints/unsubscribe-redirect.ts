import type { Endpoint } from 'payload'

import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import { UNSUBSCRIBE_PATH } from '../../paths'

/**
 * `GET /api/subscribers/unsubscribe`: redirect a person to the unsubscribe page.
 *
 * The `List-Unsubscribe` header carries one https URI, and two callers hit
 * it: a mailbox provider doing one-click POSTs it (the POST handler), and
 * a person whose client renders the header as a link GETs it. Without this
 * the second gets a 404 or 405, an unsubscribe link that appears broken,
 * which is what makes someone press "report spam" instead.
 *
 * A GET here only redirects. Mail scanners and link previews issue GETs on
 * every URL in a message; acting would unsubscribe people who never
 * clicked. Acting on load is safe on the page, where a person is present.
 */
export const unsubscribeRedirectEndpoint: Endpoint = {
  method: 'get',
  path: '/unsubscribe',
  handler: (req) => {
    const url = new URL(req.url ?? '', req.payload.config.serverURL)
    const token = url.searchParams.get('token') ?? ''
    const localeParam = url.searchParams.get('locale')
    const locale = isSiteLocale(req.payload, localeParam)
      ? localeParam
      : defaultLocaleOf(req.payload)

    const target = `${req.payload.config.serverURL}/${locale}${UNSUBSCRIBE_PATH}?token=${encodeURIComponent(token)}`

    // 303: the result is a GET-able page whatever the original method.
    return Response.redirect(target, 303)
  },
}

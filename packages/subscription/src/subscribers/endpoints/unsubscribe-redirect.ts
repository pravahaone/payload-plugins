import type { Endpoint } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { UNSUBSCRIBE_PATH } from '../../paths'

/**
 * The `GET /api/subscribers/unsubscribe` endpoint, which redirects a person
 * to the unsubscribe page. `List-Unsubscribe` carries one HTTPS address: a
 * mailbox provider's one-click unsubscribe posts to it, and a person whose
 * mail client shows the header as a link opens it, and would otherwise get a
 * `404` and might report the mail as spam instead.
 *
 * It only redirects: mail scanners and link previews open every link in a
 * message, and acting would unsubscribe people who never clicked. The page
 * must not act on load either, since some scanners run it.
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
      : getDefaultLocale(req.payload)

    // A link that ends one topic's subscription names its tag.
    const tag = url.searchParams.get('tag')
    const target = `${req.payload.config.serverURL}/${locale}${UNSUBSCRIBE_PATH}?token=${encodeURIComponent(token)}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`

    // 303: the result is a GET-able page whatever the original method.
    return Response.redirect(target, 303)
  },
}

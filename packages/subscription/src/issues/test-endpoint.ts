import { APIError, NotFound, type Endpoint } from 'payload'

import {
  deliverEmail,
  formatMessage,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'
import {
  getDefaultLocale,
  isSiteLocale,
  readJsonBody,
} from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../access'
import { getNewsletterEmailMessages } from '../email/get-newsletter-email-messages'
import { getPostalAddressLines } from '../lib/postal-address'
import type { ResolvedSubscriptionOptions } from '../options'
import {
  getIssueContent,
  renderIssueMessage,
  renderSnapshot,
} from './get-issue-content'

// server-strings: staff — an admin sends a test of a document's mail to themself

type Body = {
  collection?: unknown
  id?: unknown
  locale?: unknown
  preview?: unknown
}

/**
 * The `POST /api/issues/test` endpoint, which renders a document's latest
 * version, a draft included, as an issue in one language and mails it to the
 * staff member asking, with the subject marked as a test and footer links
 * that lead nowhere. With `preview: true` nothing is sent. Answers with the
 * subject and the HTML. Needs `resendIssues`.
 */
export const testIssueEndpoint = (
  options: ResolvedSubscriptionOptions,
): Endpoint => ({
  method: 'post',
  path: '/test',
  handler: async (req) => {
    const { payload } = req
    const email = (req.user as { email?: unknown } | null)?.email
    if (!hasAnyPermission(req, 'resendIssues') || typeof email !== 'string') {
      throw new APIError('You may not send a test of a document.', 403)
    }

    const body = await readJsonBody<Body>(req)
    const collection =
      typeof body.collection === 'string' ? body.collection : ''
    const id =
      typeof body.id === 'string' || typeof body.id === 'number' ? body.id : ''
    if (
      !options.collections.some((entry) => entry.slug === collection) ||
      !id
    ) {
      throw new APIError('Name a document of a collection that mails.', 400)
    }
    const locale = isSiteLocale(payload, body.locale)
      ? body.locale
      : getDefaultLocale(payload)

    const content = await getIssueContent({
      collection,
      draft: true,
      id,
      kind: 'publish',
      locale,
      options,
      payload,
      req,
    }).catch((error: unknown) => {
      // A document that is not there has nothing to send; any other
      // failure is the server's.
      if (error instanceof NotFound) return undefined
      throw error
    })
    if (!content?.body) {
      throw new APIError('The document has nothing to send.', 409)
    }

    const taken = await renderSnapshot({
      contents: { [locale]: content },
      options,
      payload,
    })
    if ('error' in taken) throw new APIError(taken.error, 409)
    const issue = taken.snapshot[locale]!

    const { html, text } = await renderIssueMessage({
      content: issue,
      email,
      locale,
      options,
      payload,
      postalAddress: await getPostalAddressLines(payload, req),
      // A test reader is no subscriber: the footer's links lead nowhere.
      preferencesUrl: '#',
      unsubscribeUrl: '#',
    })
    const subject = formatMessage(
      locale,
      getNewsletterEmailMessages(locale, getMessagingOptions(payload).messages)
        .issue.testSubject,
      { subject: issue.subject },
    )

    if (body.preview !== true) {
      await deliverEmail(payload, { html, subject, text, to: email }, { req })
    }

    // answer: the test mail's subject and HTML
    return Response.json({ html, subject })
  },
})

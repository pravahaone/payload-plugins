import type { Payload, PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'

import {
  emailKit,
  renderEmail,
  type EmailContext,
  type Fact,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { defaultLocaleOf } from '@pravahaone/shared/payload'

const Notice = ({
  actionLabel,
  actionUrl,
  context,
  facts,
  heading,
  intro,
  notes,
}: {
  actionLabel: string
  actionUrl: string
  context: EmailContext
  facts: Fact[]
  heading: string
  intro: string
  notes: string[]
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={intro}>
      <Heading>{heading}</Heading>
      <Paragraph>{intro}</Paragraph>
      <Facts items={facts} />
      {notes.map((note) => (
        <Paragraph key={note}>{note}</Paragraph>
      ))}
      <ActionButton href={actionUrl}>{actionLabel}</ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Staff are told that a stay or a registration was cancelled, in English
 * as the admin panel is, like the review request and the vouch notice
 * (the site's name and links from its default language): who, where, when, who cancelled it, and what it freed, with a link
 * to the record in the admin. A failure to reach one of them is logged
 * and the others still get theirs.
 */
export const sendCancellationNotice = async ({
  collection,
  facts,
  heading,
  id,
  intro,
  notes = [],
  payload,
  recipients,
  req,
  subject,
}: {
  collection: string
  facts: Fact[]
  heading: string
  id: number | string
  intro: string
  notes?: string[]
  payload: Payload
  recipients: readonly string[]
  /** The write the message tells of: inside its transaction the message waits for its commit. */
  req?: PayloadRequest
  subject: string
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      collection,
      id: String(id),
      msg: 'reservation: nobody to tell of a cancellation',
    })
    return
  }
  const context = await siteEmailContext(payload, defaultLocaleOf(payload))
  const { html, text } = await renderEmail(
    <Notice
      actionLabel="Open it in the admin"
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${collection}/${id}`,
        serverURL: payload.config.serverURL,
      })}
      context={context}
      facts={facts}
      heading={heading}
      intro={intro}
      notes={notes}
    />,
  )
  for (const to of recipients) {
    try {
      await deliverEmail(payload, { html, subject, text, to }, { req })
    } catch (error) {
      payload.logger.error({
        collection,
        err: error,
        id: String(id),
        msg: 'reservation: failed to tell staff of a cancellation',
        recipient: to,
      })
    }
  }
}

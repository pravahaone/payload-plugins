import type { Payload, PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'

import {
  createEmailKit,
  renderEmail,
  type EmailContext,
  type Fact,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { getDefaultLocale } from '@pravahaone/shared/payload'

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
  const { ActionButton, Facts, Heading, Layout, Paragraph } =
    createEmailKit(context)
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
 * Tells staff that a stay or a registration was cancelled, or changed in a way
 * they need to act on: who, where, when, who cancelled it and what it freed,
 * with a link to it in the admin panel. Written in English, as the admin panel
 * is, with the app's name and links in its default language. A failure to reach
 * one recipient is logged and the others are still sent.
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
  /**
   * The request of the write the email reports; inside its transaction, the
   * email waits for the commit.
   */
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
  const context = await buildSiteEmailContext(
    payload,
    getDefaultLocale(payload),
  )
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

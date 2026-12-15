import type { BasePayload, PayloadRequest } from 'payload'

import {
  createEmailKit,
  formatMessage,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'

import { getNewsletterEmailMessages } from './get-newsletter-email-messages'

export type ConfirmSubscriptionEmailProps = {
  context: EmailContext
  /** The recipient, named in the footer. */
  email: string
  /** The names of the mailings the person asked for, in their language. */
  tags: string[]
  /** The confirmation link. */
  url: string
}

/** Returns the tag names as one phrase, in the locale's own list style. */
const listTags = (locale: string, tags: string[]): string => {
  try {
    return new Intl.ListFormat(locale, { type: 'conjunction' }).format(tags)
  } catch {
    return tags.join(', ')
  }
}

/**
 * The double opt-in email: what the person asked for, the one button that
 * confirms it, and the assurance that nothing is sent otherwise. Its footer
 * is the account footer, not the newsletter one, since there is nothing to
 * unsubscribe from yet.
 */
export const ConfirmSubscriptionEmail = ({
  context,
  email,
  tags,
  url,
}: ConfirmSubscriptionEmailProps) => {
  const { AccountFooter, ActionButton, Heading, Layout, Link, Paragraph } =
    createEmailKit(context)
  const { locale } = context.site
  const strings = getNewsletterEmailMessages(locale, context.messages)
  const copy = strings.confirm
  const values = {
    email,
    site: context.site.name,
    tags: listTags(locale, tags),
  }
  const text = (template: string) => formatMessage(locale, template, values)
  return (
    <Layout
      footer={<AccountFooter email={email} />}
      preview={text(copy.preview)}
    >
      <Heading>{text(copy.heading)}</Heading>
      {copy.body.map((paragraph) => (
        <Paragraph key={paragraph}>{text(paragraph)}</Paragraph>
      ))}
      <ActionButton href={url}>{text(copy.button)}</ActionButton>
      <Paragraph muted>
        {strings.link.fallback} <Link href={url}>{url}</Link>
      </Paragraph>
      {copy.after.map((paragraph) => (
        <Paragraph key={paragraph} muted>
          {text(paragraph)}
        </Paragraph>
      ))}
    </Layout>
  )
}

/**
 * Renders the double opt-in email in `locale` and sends it to `email`, queued
 * with `req`'s write where it has one.
 */
export const sendConfirmSubscriptionEmail = async (
  payload: BasePayload,
  {
    email,
    locale,
    tags,
    url,
  }: Omit<ConfirmSubscriptionEmailProps, 'context'> & { locale: string },
  { req }: { req?: PayloadRequest } = {},
): Promise<void> => {
  const context = await buildSiteEmailContext(payload, locale)
  const { html, text } = await renderEmail(
    <ConfirmSubscriptionEmail
      context={context}
      email={email}
      tags={tags}
      url={url}
    />,
  )
  await deliverEmail(
    payload,
    {
      html,
      subject: formatMessage(
        locale,
        getNewsletterEmailMessages(locale, context.messages).confirm.subject,
        {
          site: context.site.name,
        },
      ),
      text,
      to: email,
    },
    { req },
  )
}

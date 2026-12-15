import { Img, Text } from 'react-email'

import {
  CONTENT_WIDTH,
  createEmailKit,
  getEmailMessages,
  formatMessage,
  Heading,
  Link,
  NewsletterFooter,
  RichText,
  type EmailContext,
  type RichTextProps,
} from '@pravahaone/payload-messaging/email'

import { getNewsletterEmailMessages } from './get-newsletter-email-messages'

export type NewsletterIssueProps = {
  /** The issue's rich-text body. */
  body: unknown
  /** Who wrote it, under the heading. */
  byline?: string
  /** The issue on the web, which the heading and the closing button link to. */
  browserUrl?: string
  context: EmailContext
  /**
   * The recipient, named in the footer; absent for the archive copy, which
   * has no footer.
   */
  email?: string
  /** A title above the body; omitted when the body opens with its own. */
  heading?: string
  /** A feature image above the heading, sized to the card. */
  image?: { alt: string; height?: number; src: string; width?: number }
  /** The sender's name and postal address, printed in the footer. */
  postalAddress?: string[]
  preferencesUrl?: string
  /** The inbox preview line. */
  preview?: string
  /**
   * The tags the reader is mailed this for, each with its own unsubscribe
   * link.
   */
  topics?: { name: string; unsubscribeUrl: string }[]
  unsubscribeUrl?: string
} & Pick<RichTextProps, 'blocks' | 'hrefFor'>

/**
 * A newsletter issue email: the app's header, the body as the editor wrote
 * it, and the footer the law and the reader both need. One template for every
 * issue, so the organization's mail looks its own without an editor
 * designing each one.
 */
export const NewsletterIssue = ({
  blocks,
  body,
  browserUrl,
  byline,
  context,
  email,
  heading,
  hrefFor,
  image,
  postalAddress,
  preferencesUrl,
  preview,
  topics,
  unsubscribeUrl,
}: NewsletterIssueProps) => {
  const { ActionButton, Layout } = createEmailKit(context)
  const { messages, site, theme } = context
  const strings = getEmailMessages(site.locale, messages).newsletter
  const small = {
    color: theme.colors['ink-muted'],
    fontFamily: theme.fonts.body,
    fontSize: 13,
    lineHeight: 1.5,
  }
  const imageWidth = image?.width
    ? Math.min(image.width, CONTENT_WIDTH)
    : CONTENT_WIDTH
  return (
    <Layout
      footer={
        email && unsubscribeUrl ? (
          <NewsletterFooter
            email={email}
            messages={messages}
            postalAddress={postalAddress}
            preferencesUrl={preferencesUrl}
            site={site}
            theme={theme}
            topics={topics}
            unsubscribeUrl={unsubscribeUrl}
          />
        ) : undefined
      }
      preview={preview}
    >
      {browserUrl ? (
        <Text style={{ ...small, margin: '0 0 16px' }}>
          <Link
            href={browserUrl}
            style={{ color: theme.colors['ink-muted'] }}
            theme={theme}
          >
            {strings.browser}
          </Link>
        </Text>
      ) : null}
      {image ? (
        <Img
          alt={image.alt}
          height={
            image.width && image.height
              ? Math.round((image.height / image.width) * imageWidth)
              : undefined
          }
          src={image.src}
          style={{
            borderRadius: theme.radius,
            display: 'block',
            height: 'auto',
            margin: '0 0 20px',
            maxWidth: '100%',
          }}
          width={imageWidth}
        />
      ) : null}
      {heading ? (
        <Heading
          style={byline ? { margin: '0 0 4px' } : undefined}
          theme={theme}
        >
          {browserUrl ? (
            <Link
              href={browserUrl}
              style={{ color: 'inherit', textDecoration: 'none' }}
              theme={theme}
            >
              {heading}
            </Link>
          ) : (
            heading
          )}
        </Heading>
      ) : null}
      {byline ? (
        <Text style={{ ...small, margin: '0 0 20px' }}>{byline}</Text>
      ) : null}
      <RichText
        blocks={blocks}
        content={body}
        hrefFor={hrefFor}
        site={site}
        theme={theme}
      />
      {browserUrl ? (
        <ActionButton href={browserUrl}>
          {formatMessage(
            site.locale,
            getNewsletterEmailMessages(site.locale, messages).issue.readOn,
            { site: site.name },
          )}
        </ActionButton>
      ) : null}
    </Layout>
  )
}

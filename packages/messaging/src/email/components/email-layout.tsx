import { Fragment, type ReactNode } from 'react'
import {
  Body,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from 'react-email'

import type { EmailContext } from '../context'
import { getEmailMessages, formatMessage } from '../messages'

const WIDTH = 600
const INSET = 32

/** The width the card leaves for content, which images size themselves to. */
export const CONTENT_WIDTH = WIDTH - 2 * INSET

/**
 * The document every message renders into: a centered card on the theme's
 * sunken surface, the app's name above, the footer below. Tables and inline
 * styles throughout, because Outlook lays out through Word's engine and Gmail
 * drops `<style>` it does not understand; a small `<style>` block carries only
 * the mobile width rule, which the clients that honor media queries use and
 * the rest ignore harmlessly.
 */
export const EmailLayout = ({
  children,
  footer,
  preview,
  site,
  theme,
}: EmailContext & {
  children: ReactNode
  /** The footer's content, below the rule; the layout supplies the frame. */
  footer?: ReactNode
  /**
   * The inbox preview line, shown beside the subject before the message
   * opens.
   */
  preview?: string
}) => (
  <Html dir="ltr" lang={site.locale}>
    <Head>
      <meta content="text/html; charset=UTF-8" httpEquiv="Content-Type" />
      <meta content="width=device-width, initial-scale=1" name="viewport" />
      <meta content="light" name="color-scheme" />
      <meta content="light" name="supported-color-schemes" />
      <style>{`
          @media only screen and (max-width: ${WIDTH + 20}px) {
            .email-card { width: 100% !important; border-radius: 0 !important; }
            .email-inner { padding: 24px 20px !important; }
          }
        `}</style>
    </Head>
    {/* react-email's Body says `lang="en"` unless told, over the html's. */}
    <Body
      lang={site.locale}
      style={{
        backgroundColor: theme.colors['surface-sunken'],
        color: theme.colors.ink,
        fontFamily: theme.fonts.body,
        margin: 0,
        padding: 0,
      }}
    >
      {preview ? <Preview>{preview}</Preview> : null}
      {/* A table cell grows to its widest word, so a link or code printed
          whole would widen the card and every paragraph with it: every text
          in the card may break anywhere instead. */}
      <Container
        className="email-card"
        style={{
          backgroundColor: theme.colors['surface-raised'],
          borderRadius: theme.radius,
          margin: '24px auto',
          maxWidth: WIDTH,
          overflowWrap: 'anywhere',
          width: '100%',
          wordBreak: 'break-word',
        }}
      >
        <Section
          className="email-inner"
          style={{ padding: `28px ${INSET}px 8px`, textAlign: 'left' }}
        >
          <Link
            href={site.url}
            style={{
              color: theme.colors.ink,
              fontFamily: theme.fonts.display,
              fontSize: 18,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            {site.name}
          </Link>
        </Section>
        <Section
          className="email-inner"
          style={{ padding: `16px ${INSET}px 32px`, textAlign: 'left' }}
        >
          {children}
        </Section>
        {footer ? (
          <Section
            className="email-inner"
            style={{
              borderTop: `${theme.ruleWidth}px solid ${theme.colors.rule}`,
              padding: `20px ${INSET}px 28px`,
            }}
          >
            {footer}
          </Section>
        ) : null}
      </Container>
    </Body>
  </Html>
)

/**
 * The footer of a message about the recipient's own account: why they got
 * it, and that ignoring it is safe. Newsletter issues use their own footer,
 * with the unsubscribe link the law requires.
 */
export const AccountFooter = ({
  email,
  ignorable = true,
  messages,
  site,
  theme,
}: EmailContext & {
  email: string
  /** Whether "you can ignore this" is true of the message. */
  ignorable?: boolean
}) => {
  const strings = getEmailMessages(site.locale, messages).footer
  const style = {
    color: theme.colors['ink-muted'],
    fontFamily: theme.fonts.body,
    fontSize: 13,
    lineHeight: 1.5,
    margin: '0 0 6px',
  }
  return (
    <>
      <Text style={style}>
        {formatMessage(site.locale, strings.account, {
          email,
          site: site.name,
        })}
      </Text>
      {ignorable ? <Text style={style}>{strings.ignore}</Text> : null}
    </>
  )
}

/**
 * The footer of a newsletter issue: why the reader has it, who sent it and
 * where, and the way out. The postal address is the one anti-spam laws ask
 * every mailing to carry. The unsubscribe link is the one a person looks
 * for, whatever the `List-Unsubscribe` header offers the mailbox; it is
 * printed in the reader's language because the footer is the one part of an
 * issue everyone has to be able to read. Given the topics the reader gets
 * the issue for, it names them and offers to leave each one or all of them.
 */
export const NewsletterFooter = ({
  email,
  messages,
  postalAddress,
  preferencesUrl,
  site,
  theme,
  topics = [],
  unsubscribeUrl,
}: EmailContext & {
  email: string
  /**
   * The sender's name and postal address, one line each, printed on one
   * line.
   */
  postalAddress?: string[]
  /** The account's subscription settings, for readers who have an account. */
  preferencesUrl?: string
  /**
   * The topics the reader is mailed this for, each with the link that ends
   * that one subscription.
   */
  topics?: { name: string; unsubscribeUrl: string }[]
  /** The link that ends every subscription. */
  unsubscribeUrl: string
}) => {
  const strings = getEmailMessages(site.locale, messages).newsletter
  const style = {
    color: theme.colors['ink-muted'],
    fontFamily: theme.fonts.body,
    fontSize: 13,
    lineHeight: 1.5,
    margin: '0 0 6px',
  }
  const linkStyle = {
    color: theme.colors['ink-muted'],
    textDecoration: 'underline',
  }
  return (
    <>
      <Text style={style}>
        {topics.length > 0
          ? formatMessage(site.locale, strings.reasonTopics, {
              email,
              site: site.name,
              topics: new Intl.ListFormat(site.locale, {
                type: 'conjunction',
              }).format(topics.map((topic) => topic.name)),
            })
          : formatMessage(site.locale, strings.reason, {
              email,
              site: site.name,
            })}
      </Text>
      {postalAddress?.length ? (
        <Text style={style}>{postalAddress.join(', ')}</Text>
      ) : null}
      <Text style={style}>
        {topics.map((topic) => (
          <Fragment key={topic.unsubscribeUrl}>
            <Link href={topic.unsubscribeUrl} style={linkStyle}>
              {formatMessage(site.locale, strings.unsubscribeTopic, {
                topic: topic.name,
              })}
            </Link>
            {' · '}
          </Fragment>
        ))}
        <Link href={unsubscribeUrl} style={linkStyle}>
          {topics.length > 0 ? strings.unsubscribeAll : strings.unsubscribe}
        </Link>
        {preferencesUrl ? (
          <>
            {' · '}
            <Link href={preferencesUrl} style={linkStyle}>
              {strings.preferences}
            </Link>
          </>
        ) : null}
      </Text>
    </>
  )
}

import type { BasePayload } from 'payload'

import {
  createEmailKit,
  formatMessage,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'

import {
  getProfileEmailMessages,
  type ProfileEmailMessages,
} from './get-profile-email-messages'

/** Every email the plugin sends about an account, named for its moment. */
export type AuthEmailKind = keyof ProfileEmailMessages['messages']

/**
 * The messages that must not say ignoring them is safe: each tells the
 * reader to act if the change was not theirs, or that something happens
 * unless they act.
 */
const NOT_IGNORABLE: readonly AuthEmailKind[] = [
  'authenticatorAppRemoved',
  'backupCodesRenewed',
  'erasureWarning',
  'passkeyRemoved',
  'twoFactorOff',
  'twoFactorResetLink',
  'twoFactorResetStarted',
  'newSignIn',
  'passwordChanged',
  'resetAfterUndo',
  'revertEmail',
  'signInAdded',
  'addressAdded',
  'relationshipAccepted',
  'relationshipRecorded',
]

type AuthEmailProps = {
  /** A one-time code, printed large; the message names what it is for. */
  code?: string
  context: EmailContext
  /** The recipient, named in the footer. */
  email: string
  kind: AuthEmailKind
  /** The link behind the button, when the message has one. */
  url?: string
  /** What the copy's placeholders stand for; `site` is supplied. */
  values?: Record<string, string>
}

/**
 * One template for every account message: a heading, the paragraphs that
 * say what happened, then the one thing to do (a button with the same link
 * written out for clients that drop buttons, or a code), and the sentences
 * about expiry and about what happens if the reader does nothing. The
 * footer says why the message came. Copy lives in the locale files under
 * the kind's name, so a new message is a new entry there, not a new
 * template.
 *
 * A kind whose copy names `facts` (label by key) prints, after its
 * `intro`, the particulars the caller gives under those keys in `values`,
 * set apart; one it has no value for is left out.
 */
export const AuthEmail = ({
  code,
  context,
  email,
  kind,
  url,
  values = {},
}: AuthEmailProps) => {
  const {
    AccountFooter,
    ActionButton,
    Facts,
    Heading,
    Layout,
    Link,
    Paragraph,
  } = createEmailKit(context)
  const strings = getProfileEmailMessages(context.site.locale, context.messages)
  const copy = strings.messages[kind]
  const all = { ...values, site: context.site.name }
  const text = (template: string) =>
    formatMessage(context.site.locale, template, all)
  return (
    <Layout
      footer={
        <AccountFooter
          email={email}
          ignorable={!NOT_IGNORABLE.includes(kind)}
        />
      }
      preview={text(copy.preview)}
    >
      <Heading>{text(copy.heading)}</Heading>
      {'intro' in copy
        ? copy.intro.map((paragraph) => (
            <Paragraph key={paragraph}>{text(paragraph)}</Paragraph>
          ))
        : null}
      {'facts' in copy ? (
        <Facts
          items={Object.entries(copy.facts)
            .filter(([key]) => values[key])
            .map(([key, label]) => ({ label, value: values[key] }))}
        />
      ) : null}
      {copy.body.map((paragraph) => (
        <Paragraph key={paragraph}>{text(paragraph)}</Paragraph>
      ))}
      {code ? (
        <Paragraph
          style={{
            fontSize: 32,
            fontWeight: 700,
            letterSpacing: '0.2em',
            margin: '24px 0',
          }}
        >
          {code}
        </Paragraph>
      ) : null}
      {url && 'button' in copy ? (
        <>
          <ActionButton href={url}>{text(copy.button)}</ActionButton>
          <Paragraph muted>
            {strings.link.fallback} <Link href={url}>{url}</Link>
          </Paragraph>
        </>
      ) : null}
      {copy.after.map((paragraph) => (
        <Paragraph key={paragraph} muted>
          {text(paragraph)}
        </Paragraph>
      ))}
    </Layout>
  )
}

/** Returns a message rendered for sending: subject, html and text. */
export const renderAuthEmail = async (
  payload: BasePayload,
  { locale, ...props }: Omit<AuthEmailProps, 'context'> & { locale: string },
): Promise<{ html: string; subject: string; text: string }> => {
  const context = await buildSiteEmailContext(payload, locale)
  const { html, text } = await renderEmail(
    <AuthEmail context={context} {...props} />,
  )
  const copy = getProfileEmailMessages(locale, context.messages).messages[
    props.kind
  ]
  return {
    html,
    subject: formatMessage(locale, copy.subject, {
      ...props.values,
      site: context.site.name,
    }),
    text,
  }
}

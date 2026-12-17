import type { BasePayload } from 'payload'

import {
  createEmailKit,
  formatMessage,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'

import { getProfileEmailMessages } from './get-profile-email-messages'

/** A button or link of the welcome mail: where it goes and what it says. */
type WelcomeAction = { href: string; label: string }

/** The most actions of other modules one welcome mail shows. */
export const MAX_WELCOME_MODULE_ACTIONS = 2

/** What the welcome mail is built from. */
export type WelcomeEmailProps = {
  /** The account page, the main button once no optional step is open. */
  accountUrl: string
  /** The checklist's count of open steps, as a link under the button. */
  checklist: null | WelcomeAction
  context: EmailContext
  /** The address the member joined with, which the mail goes to. */
  email: string
  /** The first open optional step, by its own action label. */
  firstOpen: null | WelcomeAction
  /** How the member joined. */
  joined: 'apple' | 'google' | 'link' | 'password'
  /**
   * The actions other modules add, after the main button: at most
   * `MAX_WELCOME_MODULE_ACTIONS` are shown.
   */
  moduleActions?: readonly WelcomeAction[]
  /** The other ways to sign in the app has on, in the order shown. */
  otherWays: readonly ('apple' | 'google' | 'mail' | 'passkey' | 'password')[]
  /** Whether the member is known to have kept their address private. */
  privateAddress: boolean
}

/**
 * The welcome mail, one for every new account: how the member joined, naming
 * the address; the other ways to sign in, as a list; and one main button,
 * the first open optional step by its own action label, with the count of
 * open steps as a link to the checklist under it. With no step open the
 * button goes to the account.
 */
export const WelcomeEmail = ({
  accountUrl,
  checklist,
  context,
  email,
  firstOpen,
  joined,
  moduleActions = [],
  otherWays,
  privateAddress,
}: WelcomeEmailProps) => {
  const { AccountFooter, ActionButton, Heading, Layout, Link, Paragraph } =
    createEmailKit(context)
  const { locale, name: site } = context.site
  const copy = getProfileEmailMessages(locale, context.messages).welcome
  const text = (template: string) =>
    formatMessage(locale, template, { email, site })
  const main = firstOpen ?? { href: accountUrl, label: copy.account }
  return (
    <Layout
      footer={<AccountFooter email={email} />}
      preview={text(copy.subject)}
    >
      <Heading>{text(copy.subject)}</Heading>
      {privateAddress ? (
        <>
          <Paragraph>{copy.joined.private}</Paragraph>
          <Paragraph>{text(copy.joined.privateAddress)}</Paragraph>
        </>
      ) : (
        <Paragraph>{text(copy.joined[joined])}</Paragraph>
      )}
      {otherWays.length > 0 ? (
        <>
          <Paragraph>{copy.otherWays}</Paragraph>
          <Paragraph>
            {otherWays.map((way) => (
              <span key={way}>
                {'• '}
                {text(copy.ways[way])}
                <br />
              </span>
            ))}
          </Paragraph>
        </>
      ) : null}
      <ActionButton href={main.href}>{main.label}</ActionButton>
      {checklist ? (
        <Paragraph muted>
          <Link href={checklist.href}>{checklist.label}</Link>
        </Paragraph>
      ) : null}
      {moduleActions.slice(0, MAX_WELCOME_MODULE_ACTIONS).map((action) => (
        <ActionButton key={action.href} href={action.href}>
          {action.label}
        </ActionButton>
      ))}
    </Layout>
  )
}

/** Returns the welcome mail rendered for sending: subject, html and text. */
export const renderWelcomeEmail = async (
  payload: BasePayload,
  { locale, ...props }: Omit<WelcomeEmailProps, 'context'> & { locale: string },
): Promise<{ html: string; subject: string; text: string }> => {
  const context = await buildSiteEmailContext(payload, locale)
  const { html, text } = await renderEmail(
    <WelcomeEmail context={context} {...props} />,
  )
  return {
    html,
    subject: formatMessage(
      locale,
      getProfileEmailMessages(locale, context.messages).welcome.subject,
      { site: context.site.name },
    ),
    text,
  }
}

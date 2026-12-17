import type { BasePayload } from 'payload'

import {
  createEmailKit,
  formatMessage,
  getEmailMessages,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'

import { getProfileEmailMessages } from './get-profile-email-messages'

/** What the mail to an address with no account is built from. */
type NoAccountEmailProps = {
  /** What was asked for the address: a sign-in, or the help page's check. */
  asked: 'signIn' | 'whichAddress'
  context: EmailContext
  /** The address asked for, which the mail goes to. */
  email: string
  /** The providers the app has on, each with a button. */
  providers: readonly ('apple' | 'google')[]
  /** The sign-in page: every button but the last opens it. */
  signInUrl: string
  /** The sign-up page. */
  signUpUrl: string
}

/**
 * The mail to an address that was asked for and has no account: what was
 * asked, that no account is under the address, a button for each other way
 * the person may have joined (the providers the app has on, and another
 * email address), and one to create an account. Each button opens a page of
 * the app, where the person presses; none starts a provider's flow. The
 * footer does not say the address belongs to an account.
 */
const NoAccountEmail = ({
  asked,
  context,
  email,
  providers,
  signInUrl,
  signUpUrl,
}: NoAccountEmailProps) => {
  const { ActionButton, Heading, Layout, Paragraph } = createEmailKit(context)
  const { locale, name: site } = context.site
  const copy = getProfileEmailMessages(locale, context.messages).noAccount
  const text = (template: string) =>
    formatMessage(locale, template, { email, site })
  const footer = getEmailMessages(locale, context.messages).footer.notice
  return (
    <Layout
      footer={<Paragraph muted>{text(footer)}</Paragraph>}
      preview={`${text(copy.asked[asked])} ${copy.none}`}
    >
      <Heading>{copy.subject}</Heading>
      <Paragraph>
        {text(copy.asked[asked])} {copy.none}
      </Paragraph>
      <Paragraph>{copy.otherWays}</Paragraph>
      {providers.map((provider) => (
        <ActionButton key={provider} href={signInUrl}>
          {copy.buttons[provider]}
        </ActionButton>
      ))}
      <ActionButton href={signInUrl}>{copy.buttons.email}</ActionButton>
      {providers.includes('apple') ? (
        <Paragraph>{copy.privateAddress}</Paragraph>
      ) : null}
      <Paragraph>{copy.newHere}</Paragraph>
      <ActionButton href={signUpUrl}>{copy.buttons.signUp}</ActionButton>
      <Paragraph muted>{copy.after}</Paragraph>
    </Layout>
  )
}

/** Returns the mail rendered for sending: subject, html and text. */
export const renderNoAccountEmail = async (
  payload: BasePayload,
  {
    locale,
    ...props
  }: Omit<NoAccountEmailProps, 'context'> & { locale: string },
): Promise<{ html: string; subject: string; text: string }> => {
  const context = await buildSiteEmailContext(payload, locale)
  const { html, text } = await renderEmail(
    <NoAccountEmail context={context} {...props} />,
  )
  return {
    html,
    subject: getProfileEmailMessages(locale, context.messages).noAccount
      .subject,
    text,
  }
}

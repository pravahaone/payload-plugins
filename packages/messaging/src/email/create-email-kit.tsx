import type { ComponentProps, JSX } from 'react'

import { ActionButton } from './components/action-button'
import { Badges } from './components/badges'
import { Divider } from './components/divider'
import {
  AccountFooter,
  EmailLayout,
  NewsletterFooter,
} from './components/email-layout'
import { Facts } from './components/facts'
import { Image } from './components/image'
import { Heading, Link, Paragraph } from './components/typography'
import type { EmailContext } from './context'
import { RichText } from './rich-text/rich-text'

type Without<P, K extends keyof EmailContext> = Omit<P, K>

/** The email components with the message's site and theme already applied. */
type EmailKit = {
  Layout: (
    props: Without<ComponentProps<typeof EmailLayout>, 'site' | 'theme'>,
  ) => JSX.Element
  AccountFooter: (
    props: Without<ComponentProps<typeof AccountFooter>, 'site' | 'theme'>,
  ) => JSX.Element
  NewsletterFooter: (
    props: Without<ComponentProps<typeof NewsletterFooter>, 'site' | 'theme'>,
  ) => JSX.Element
  RichText: (
    props: Without<ComponentProps<typeof RichText>, 'site' | 'theme'>,
  ) => JSX.Element
  Heading: (
    props: Without<ComponentProps<typeof Heading>, 'theme'>,
  ) => JSX.Element
  Paragraph: (
    props: Without<ComponentProps<typeof Paragraph>, 'theme'>,
  ) => JSX.Element
  Link: (props: Without<ComponentProps<typeof Link>, 'theme'>) => JSX.Element
  ActionButton: (
    props: Without<ComponentProps<typeof ActionButton>, 'theme'>,
  ) => JSX.Element
  Badges: (props: ComponentProps<typeof Badges>) => JSX.Element
  Divider: () => JSX.Element
  Facts: (props: Without<ComponentProps<typeof Facts>, 'theme'>) => JSX.Element
  Image: (props: Without<ComponentProps<typeof Image>, 'theme'>) => JSX.Element
}

/**
 * Returns the email components bound to one message's context, so that a
 * template names the theme once. Built per render: the components exist only
 * for the tree being rendered to a string, and there is no reconciliation
 * to keep them stable across.
 */
export const createEmailKit = ({
  messages,
  site,
  theme,
}: EmailContext): EmailKit => ({
  Layout: (props) => <EmailLayout {...props} site={site} theme={theme} />,
  AccountFooter: (props) => (
    <AccountFooter {...props} messages={messages} site={site} theme={theme} />
  ),
  NewsletterFooter: (props) => (
    <NewsletterFooter
      {...props}
      messages={messages}
      site={site}
      theme={theme}
    />
  ),
  RichText: (props) => <RichText {...props} site={site} theme={theme} />,
  Heading: (props) => <Heading {...props} theme={theme} />,
  Paragraph: (props) => <Paragraph {...props} theme={theme} />,
  Link: (props) => <Link {...props} theme={theme} />,
  ActionButton: (props) => <ActionButton {...props} theme={theme} />,
  Badges: (props) => <Badges {...props} />,
  Divider: () => <Divider theme={theme} />,
  Facts: (props) => <Facts {...props} theme={theme} />,
  // eslint-disable-next-line jsx-a11y/alt-text -- the props' type requires `alt`, which the spread carries
  Image: (props) => <Image {...props} theme={theme} />,
})

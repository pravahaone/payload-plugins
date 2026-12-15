import { createEmailKit, resolveEmailTheme } from '../src/email'
import { EDITORIAL_THEME } from './editorial-theme'

/**
 * The shell with one of everything, for the preview server and the
 * snapshot test. The copy carries a diacritic name and a Devanagari
 * line on purpose: the fixture is the check that both render.
 */
export default function AccountNotice({
  email = 'reader@example.org',
  url = 'https://example.org/en/account',
}: {
  email?: string
  url?: string
}) {
  const {
    AccountFooter,
    ActionButton,
    Divider,
    Facts,
    Heading,
    Layout,
    Link,
    Paragraph,
  } = createEmailKit({
    site: {
      locale: 'en',
      name: 'Example Organization',
      url: 'https://example.org',
    },
    theme: resolveEmailTheme(EDITORIAL_THEME),
  })
  return (
    <Layout
      footer={<AccountFooter email={email} />}
      preview="A preview line for the inbox"
    >
      <Heading>Your account at Example Organization</Heading>
      <Paragraph>
        A short paragraph of body copy, naming Mṛṇāl Jośī and Kiraṇ Rāv, with a
        line in Devanagari: <span lang="hi">आपका स्वागत है</span>.
      </Paragraph>
      <Facts
        items={[
          { label: 'Amount', value: '£25.00' },
          { label: 'Sessions', value: ['Morning, 9:00', 'Evening, 18:00'] },
        ]}
      />
      <ActionButton href={url}>Open your account</ActionButton>
      <Paragraph muted>
        Or copy this link: <Link href={url}>{url}</Link>
      </Paragraph>
      <Divider />
      <Heading as="h2">A second heading</Heading>
      <Paragraph>
        Muted and regular text, a facts box, a rule, a button, a link.
      </Paragraph>
    </Layout>
  )
}

import type { Payload, PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'

import {
  createEmailKit,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { getDefaultLocale } from '@pravahaone/shared/payload'

/**
 * One document the legal notice names: its title, where to open it, and
 * what is no longer so.
 */
export type LegalNoticeDocument = {
  findings: string[]
  href: string
  title: string
}

const Notice = ({
  context,
  documents,
}: {
  context: EmailContext
  documents: LegalNoticeDocument[]
}) => {
  const { ActionButton, Divider, Heading, Layout, Paragraph } =
    createEmailKit(context)
  return (
    <Layout preview="A legal document no longer says what the site does">
      <Heading>A legal document no longer says what the site does</Heading>
      <Paragraph>
        A setting changed, or a feature was switched on or off, since these were
        published. Where a value moved, a draft stating the new one is waiting:
        read it and publish it. A feature switched on needs words only a person
        can write.
      </Paragraph>
      {documents.map((document) => (
        <div key={document.href}>
          <Divider />
          <Paragraph>
            <strong>{document.title}</strong>
          </Paragraph>
          {document.findings.map((finding) => (
            <Paragraph key={finding}>{finding}</Paragraph>
          ))}
          <ActionButton href={document.href}>Open it in the admin</ActionButton>
        </div>
      ))}
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Tells whoever keeps the legal text which published documents no longer
 * say what the app does, each with a link to it in the admin panel, and
 * returns how many addresses it reached. Written in English, as the admin
 * panel is; only the site's name and links come from the default locale.
 * A failure to reach one address is logged and the others still get theirs.
 */
export const sendLegalNotice = async ({
  documents,
  payload,
  recipients,
  req,
}: {
  /** Each document with the admin path it opens at. */
  documents: (Omit<LegalNoticeDocument, 'href'> & { path: `/${string}` })[]
  payload: Payload
  recipients: readonly string[]
  req?: PayloadRequest
}): Promise<number> => {
  if (documents.length === 0 || recipients.length === 0) return 0
  const context = await buildSiteEmailContext(
    payload,
    getDefaultLocale(payload),
  )
  const { html, text } = await renderEmail(
    <Notice
      context={context}
      documents={documents.map(({ path, ...document }) => ({
        ...document,
        href: formatAdminURL({
          adminRoute: payload.config.routes.admin,
          includeBasePath: true,
          path,
          serverURL: payload.config.serverURL,
        }),
      }))}
    />,
  )
  let sent = 0
  for (const to of recipients) {
    try {
      await deliverEmail(
        payload,
        { html, subject: 'Legal documents to see to', text, to },
        { req },
      )
      sent += 1
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'legal: failed to write to whoever keeps the legal text',
        recipient: to,
      })
    }
  }
  return sent
}

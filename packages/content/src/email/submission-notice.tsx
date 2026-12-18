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

import { getContentSlugMap } from '../options'

const Notice = ({
  actionUrl,
  context,
  facts,
  formTitle,
}: {
  actionUrl: string
  context: EmailContext
  facts: Fact[]
  formTitle: string
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } =
    createEmailKit(context)
  return (
    <Layout preview={`A visitor sent “${formTitle}”`}>
      <Heading>A visitor sent “{formTitle}”</Heading>
      <Paragraph>
        What they wrote is below. Reply to this message to answer them, where
        the form asked for their address.
      </Paragraph>
      <Facts items={facts} />
      <ActionButton href={actionUrl}>Open it in the admin</ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Sends a submission to the staff a form's routes name: every answer under
 * its field's label, the locale the visitor wrote from, and a link to the
 * submission in the admin panel, with replies going to the visitor where
 * the form asked for their address. Written in English, as the admin panel
 * is; the site's name and links come from the default locale. A failure to
 * reach one address is logged and the others still get theirs.
 */
export const sendSubmissionNotice = async ({
  answers,
  formTitle,
  locale,
  payload,
  recipients,
  replyTo,
  req,
  submissionId,
}: {
  answers: { label: string; value: string }[]
  formTitle: string
  locale: null | string
  payload: Payload
  recipients: readonly string[]
  replyTo?: string
  /**
   * The submission's request: inside its transaction the notice waits for
   * the commit.
   */
  req?: PayloadRequest
  submissionId: number | string
}): Promise<void> => {
  const context = await buildSiteEmailContext(
    payload,
    getDefaultLocale(payload),
    req,
  )
  const facts: Fact[] = [
    ...answers.map(({ label, value }) => ({ label, value: value || '-' })),
    ...(locale ? [{ label: 'Language', value: locale }] : []),
  ]
  const { html, text } = await renderEmail(
    <Notice
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${getContentSlugMap(payload).formSubmissions}/${submissionId}`,
        serverURL: payload.config.serverURL,
      })}
      context={context}
      facts={facts}
      formTitle={formTitle}
    />,
  )
  for (const to of recipients) {
    try {
      await deliverEmail(
        payload,
        { html, replyTo, subject: `Form sent: ${formTitle}`, text, to },
        { req },
      )
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'forms: failed to write to staff about a submission',
        recipient: to,
        submissionId: String(submissionId),
      })
    }
  }
}

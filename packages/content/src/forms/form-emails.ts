import { toPlainText } from 'react-email'

import type { BeforeEmail } from '@payloadcms/plugin-form-builder/types'

import { deliverEmail } from '@pravahaone/payload-messaging/server'

/**
 * Hands the form builder's emails to the messaging plugin, which sends them
 * once the submission commits, and leaves the form builder none to send.
 * The guard holds the form's row until that commit, so a message sent
 * before it would hold every other submission to the form for as long as
 * the mail server takes to answer. Each email keeps the sender, the reply
 * address and the copies the form names.
 */
export const sendFormEmailsAfterCommit: BeforeEmail = async (
  emails,
  { req },
) => {
  for (const { bcc, cc, from, html, replyTo, subject, to } of emails) {
    try {
      await deliverEmail(
        req.payload,
        {
          ...(bcc ? { bcc } : {}),
          ...(cc ? { cc } : {}),
          ...(from ? { from } : {}),
          html,
          replyTo: replyTo || undefined,
          subject,
          text: toPlainText(html),
          to,
        },
        { req },
      )
    } catch (error) {
      req.payload.logger.error({
        err: error,
        msg: 'forms: failed to send a form’s email',
        recipient: to,
      })
    }
  }
  return []
}

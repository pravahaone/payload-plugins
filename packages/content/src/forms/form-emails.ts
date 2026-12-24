import { toPlainText } from 'react-email'

import type { BeforeEmail } from '@payloadcms/plugin-form-builder/types'

import { deliverEmail } from '@pravahaone/payload-messaging/server'

/** Each character the form builder escapes in an answer, and its entity. */
const ENTITIES: Record<string, string> = {
  '"': '&quot;',
  '&': '&amp;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;',
}
const CHARACTERS = Object.fromEntries(
  Object.entries(ENTITIES).map(([character, entity]) => [entity, character]),
)

const escapeHtml = (value: string): string =>
  value.replace(/["&'<>]/g, (character) => ENTITIES[character]!)

/**
 * Returns a subject or an address with its answers as they were given: the
 * form builder escapes an answer there too, though neither is HTML.
 */
const unescapeHtml = (value: string): string =>
  value.replace(/&(?:quot|amp|#39|lt|gt);/g, (entity) => CHARACTERS[entity]!)

/**
 * Returns a message with the line breaks of its answers as `<br>`. Only the
 * answers are changed, the longest first, since one can hold another: the
 * form builder's own HTML has newlines inside its tags.
 */
const breakAnswerLines = (html: string, answers: unknown[]): string =>
  answers
    .filter(
      (answer): answer is string =>
        typeof answer === 'string' && /[\r\n]/.test(answer.trim()),
    )
    .sort((a, b) => b.length - a.length)
    .map(escapeHtml)
    .reduce(
      (message, answer) =>
        message.replaceAll(answer, () => answer.replace(/\r\n|\r|\n/g, '<br>')),
      html,
    )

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
  { data, req },
) => {
  const answers = (
    (data as { submissionData?: { value?: unknown }[] | null })
      .submissionData ?? []
  ).map(({ value }) => value)
  for (const email of emails) {
    const { bcc, cc, from, replyTo, subject, to } = email
    const html = breakAnswerLines(email.html, answers)
    try {
      await deliverEmail(
        req.payload,
        {
          ...(bcc ? { bcc: unescapeHtml(bcc) } : {}),
          ...(cc ? { cc: unescapeHtml(cc) } : {}),
          ...(from ? { from: unescapeHtml(from) } : {}),
          html,
          replyTo: replyTo ? unescapeHtml(replyTo) : undefined,
          subject: unescapeHtml(subject),
          text: toPlainText(html),
          to: unescapeHtml(to),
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

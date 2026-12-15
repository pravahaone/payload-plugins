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
import {
  INCOMING_PAYMENTS_SLUG,
  type PaymentDispute,
} from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'
import { getDefaultLocale } from '@pravahaone/shared/payload'

const Notice = ({
  actionUrl,
  body,
  context,
  heading,
  inbox,
}: {
  actionUrl: string
  body: string[]
  context: EmailContext
  heading: string
  /**
   * The URL of the payments inbox document for the same money, for whoever
   * reconciles payments.
   */
  inbox: string
}) => {
  const { ActionButton, Heading, Layout, Link, Paragraph } =
    createEmailKit(context)
  return (
    <Layout preview={heading}>
      <Heading>{heading}</Heading>
      {body.map((line) => (
        <Paragraph key={line}>{line}</Paragraph>
      ))}
      <Paragraph>
        It has <Link href={inbox}>a line in the payments inbox</Link>, for
        whoever reconciles payments: set it aside once dealt with, saying what
        was done.
      </Paragraph>
      <ActionButton href={actionUrl}>Open it in the admin</ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/** What a dispute's notice says at each step: what became of the money. */
const DISPUTE_STEPS = {
  created: {
    money:
      "Stripe has taken the money back, and holds it until the dispute is settled. A response, where the bank allows one, is given in Stripe's Dashboard",
    subject: 'Payment disputed',
    title: 'A payment is disputed',
  },
  lost: {
    money: "The money stays with the payer's bank.",
    subject: 'Dispute lost',
    title: 'A dispute was lost',
  },
  won: {
    money: 'The money is back with the organization.',
    subject: 'Dispute won',
    title: 'A dispute was won',
  },
}

/** The booking a disputed payment paid toward, as the notice names it. */
export type DisputedBooking = {
  collection: string
  id: number | string
  /** "registration" or "stay". */
  noun: string
  /**
   * The part of the payment that went toward this booking, in the smallest
   * unit of `currency`.
   */
  paid: number
  currency: string
  /** How the subject names it: "Ana Ruiz, Summer retreat". */
  short: string
  /** How a sentence names it: "Ana Ruiz's registration for Summer retreat". */
  what: string
}

/**
 * Tells staff that the payer's bank disputed a payment made toward a
 * registration or a stay, or that the dispute settled: how much of what was
 * paid, why, when a response is due, and that the app changed nothing on the
 * booking. Written in English, as the admin panel is.
 *
 * The booking stays as it is while the dispute is open, and the guest is not
 * written to, since a dispute can mean a card was used without its owner's
 * knowledge. With `req`, the email waits for its transaction to commit; a
 * failure to reach one address is logged and the others are still sent.
 */
export const sendDisputeNotice = async ({
  booking,
  dispute,
  inbox,
  payload,
  recipients,
  req,
  step,
}: {
  booking: DisputedBooking
  dispute: PaymentDispute
  /**
   * The id of the payments inbox document the payment plugin created for the
   * dispute.
   */
  inbox: number | string
  payload: Payload
  recipients: readonly string[]
  req?: PayloadRequest
  step: 'created' | 'lost' | 'won'
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      collection: booking.collection,
      id: String(booking.id),
      msg: 'reservation: nobody to tell of a dispute',
    })
    return
  }
  const context = await buildSiteEmailContext(
    payload,
    getDefaultLocale(payload),
  )
  // The notice is written in English: its amounts and days too.
  const english = getFormattingLocale('en', getSiteCountry(payload))
  const told = DISPUTE_STEPS[step]
  const disputed = formatAmount(dispute.amount, dispute.currency, english)
  const paid = formatAmount(booking.paid, booking.currency, english)
  const reason = dispute.reason.replaceAll('_', ' ')
  // Staff read dates in the app's own time zone.
  const due =
    step === 'created' && dispute.dueBy
      ? ` by ${formatDateTime(dispute.dueBy, english, getReaderTimezone(payload, null))}`
      : ''
  const body =
    step === 'created'
      ? [
          `The payer's bank disputed ${disputed} of the ${paid} paid toward ${booking.what} (${reason}).`,
          `${told.money}${due}.`,
          `The site has not changed the ${booking.noun}, and does not cancel it or stop its guest checking in while the dispute is open: whether to is your decision.`,
          "The site has not written to the guest about the dispute: whether to write is your decision. A dispute can mean a card was used without its owner's knowledge.",
        ]
      : [
          `The dispute of ${disputed} of the ${paid} paid toward ${booking.what} (${reason}) was ${step}.`,
          told.money,
          `The site has not changed the ${booking.noun}: what to do with it is your decision.`,
        ]
  const admin = (path: `/${string}`) =>
    formatAdminURL({
      adminRoute: payload.config.routes.admin,
      includeBasePath: true,
      path,
      serverURL: payload.config.serverURL,
    })
  const { html, text } = await renderEmail(
    <Notice
      actionUrl={admin(`/collections/${booking.collection}/${booking.id}`)}
      body={body}
      context={context}
      heading={told.title}
      inbox={admin(`/collections/${INCOMING_PAYMENTS_SLUG}/${inbox}`)}
    />,
  )
  const subject = `${told.subject}: ${booking.short}`
  for (const to of recipients) {
    try {
      await deliverEmail(payload, { html, subject, text, to }, { req })
    } catch (error) {
      payload.logger.error({
        collection: booking.collection,
        err: error,
        id: String(booking.id),
        msg: 'reservation: failed to tell staff of a dispute',
        recipient: to,
      })
    }
  }
}

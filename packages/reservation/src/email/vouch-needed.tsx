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
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getSiteCountry } from '@pravahaone/shared'
import { getDefaultLocale } from '@pravahaone/shared/payload'

import { getCurrency } from '../options'
import { REGISTRATIONS_SLUG } from '../slugs'

const VouchNeeded = ({
  actionUrl,
  context,
  eventTitle,
  guestName,
  method,
  owing,
}: {
  actionUrl: string
  context: EmailContext
  eventTitle: string
  guestName: string
  method: null | string
  owing: string
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } =
    createEmailKit(context)
  return (
    <Layout preview={`${guestName} registered for ${eventTitle} and waits`}>
      <Heading>A registration waits for confirmation</Heading>
      <Paragraph>
        <strong>{guestName}</strong> registered for{' '}
        <strong>{eventTitle}</strong>, to be paid on arrival. The event asks for
        staff confirmation, so the registration holds no place until one of you
        vouches for it or its payment is allocated from the payments inbox.
      </Paragraph>
      <Facts
        items={[
          { label: 'Guest', value: guestName },
          { label: 'Event', value: eventTitle },
          { label: 'Owing', value: owing },
          ...(method ? [{ label: 'Means to pay by', value: method }] : []),
        ]}
      />
      <ActionButton href={actionUrl}>Open the registration</ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Tells staff at once that a registration waits for staff to confirm it (a
 * vouch), with a link to it in the admin panel. Written in English, as the
 * admin panel is; the app's name, its links and the amount owed follow its
 * default language. A failure to reach one recipient is logged and the others
 * are still sent.
 */
export const sendVouchNeededEmails = async ({
  eventTitle,
  guestName,
  payload,
  recipients,
  req,
  registration,
}: {
  eventTitle: string
  guestName: string
  payload: Payload
  recipients: readonly string[]
  /**
   * The request of the write the email reports; inside its transaction, the
   * email waits for the commit.
   */
  req?: PayloadRequest
  registration: {
    id: number | string
    payment?: {
      amountAgreed?: null | number
      amountPaid?: null | number
      currency?: null | string
      declaredMethod?: null | string
    } | null
  }
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      msg: 'reservation: nobody to tell that a registration waits for a vouch',
      registrationId: String(registration.id),
    })
    return
  }
  const locale = getDefaultLocale(payload)
  const context = await buildSiteEmailContext(payload, locale)
  const { html, text } = await renderEmail(
    <VouchNeeded
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${REGISTRATIONS_SLUG}/${registration.id}`,
        serverURL: payload.config.serverURL,
      })}
      context={context}
      eventTitle={eventTitle}
      guestName={guestName}
      method={registration.payment?.declaredMethod ?? null}
      owing={formatAmount(
        (registration.payment?.amountAgreed ?? 0) -
          (registration.payment?.amountPaid ?? 0),
        getCurrency(registration.payment, payload),
        getFormattingLocale(locale, getSiteCountry(payload)),
      )}
    />,
  )
  const subject = `Registration waits for confirmation: ${guestName}, ${eventTitle}`
  for (const to of recipients) {
    try {
      await deliverEmail(payload, { html, subject, text, to }, { req })
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'reservation: failed to tell staff a registration waits for a vouch',
        recipient: to,
        registrationId: String(registration.id),
      })
    }
  }
}

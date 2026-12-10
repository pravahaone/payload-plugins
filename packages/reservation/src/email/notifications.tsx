import type { Payload, PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'

import {
  emailKit,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import {
  formatDateTime,
  formattingLocale,
  siteCountryOf,
} from '@pravahaone/shared'
import { defaultLocaleOf } from '@pravahaone/shared/payload'

import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

/** Formats a date and time in `locale` and the location's time zone. */
const dateTimeLabel = (iso: string, locale: string, timeZone: string) =>
  formatDateTime(iso, locale, timeZone)

const ApproverNotification = ({
  actionUrl,
  checkInLabel,
  checkOutLabel,
  context,
  guestName,
  locationName,
}: {
  actionUrl: string
  checkInLabel: string
  checkOutLabel: string
  context: EmailContext
  guestName: string
  locationName: string
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={`${guestName} requested a reservation at ${locationName}`}>
      <Heading>A new reservation needs your review</Heading>
      <Paragraph>
        <strong>{guestName}</strong> requested a reservation at{' '}
        <strong>{locationName}</strong>, where you are listed as a coordinator
        (or an admin: either way, this is yours to review).
      </Paragraph>
      <Facts
        items={[
          { label: 'Guest', value: guestName },
          { label: 'Location', value: locationName },
          { label: 'Check-in', value: checkInLabel },
          { label: 'Check-out', value: checkOutLabel },
        ]}
      />
      <ActionButton href={actionUrl}>Review this reservation</ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * The review request a stay request sends on the email kit to every
 * coordinator of the location and every admin, in the site's default
 * language, pointing at the admin's reservation (the guest's
 * acknowledgment is the stay's `received` message). A failure to reach
 * one approver is logged and the others still get theirs.
 */
export const sendReservationApproverEmails = async ({
  approvers,
  guestName,
  locationName,
  payload,
  req,
  reservation,
  timeZone,
}: {
  approvers: { email: string }[]
  guestName: string
  locationName: string
  payload: Payload
  /** The write the message tells of: inside its transaction the message waits for its commit. */
  req?: PayloadRequest
  reservation: { endTime: string; id: number | string; startTime: string }
  /** The location's zone, which the stay's times are written in. */
  timeZone: string
}): Promise<void> => {
  if (approvers.length === 0) {
    payload.logger.warn({
      locationName,
      reservationId: String(reservation.id),
      msg: 'reservation: no coordinators or admins found to notify for this reservation',
    })
    return
  }

  const context = await siteEmailContext(payload, defaultLocaleOf(payload))
  const english = formattingLocale('en', siteCountryOf(payload))

  const { html, text } = await renderEmail(
    <ApproverNotification
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${RESERVATIONS_SLUG}/${reservation.id}`,
        serverURL: payload.config.serverURL,
      })}
      checkInLabel={dateTimeLabel(reservation.startTime, english, timeZone)}
      checkOutLabel={dateTimeLabel(reservation.endTime, english, timeZone)}
      context={context}
      guestName={guestName}
      locationName={locationName}
    />,
  )
  const subject = `Reservation needs review: ${guestName} at ${locationName}`

  for (const approver of approvers) {
    try {
      await deliverEmail(
        payload,
        { html, subject, text, to: approver.email },
        { req },
      )
    } catch (error) {
      payload.logger.error({
        err: error,
        recipient: approver.email,
        reservationId: String(reservation.id),
        msg: 'reservation: failed to send approver notification email',
      })
    }
  }
}

const BedNeededNotification = ({
  actionUrl,
  context,
  eventTitle,
  guestName,
  locationName,
}: {
  actionUrl: string
  context: EmailContext
  eventTitle: string
  guestName: string
  locationName: string
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={`${guestName} is confirmed for ${eventTitle} with no bed`}>
      <Heading>A confirmed guest has no bed</Heading>
      <Paragraph>
        <strong>{guestName}</strong> is now confirmed for{' '}
        <strong>{eventTitle}</strong> and asked for a bed, but no room at{' '}
        <strong>{locationName}</strong> is free for those nights. The
        registration stands without one. Find a room, or tell the guest there is
        none.
      </Paragraph>
      <Facts
        items={[
          { label: 'Guest', value: guestName },
          { label: 'Event', value: eventTitle },
          { label: 'Location', value: locationName },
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
 * Tells `approvers` that a registration confirmed other than by its own request
 * (a promotion, a vouch, an approval) asked for a bed and none was free: the
 * registration stands, and they find the bed. Written in English, as the admin
 * panel is, with a link to the registration in the admin panel. A failure to
 * reach one approver is logged and the others are still sent.
 */
export const sendBedNeededEmails = async ({
  approvers,
  eventTitle,
  guestName,
  locationName,
  payload,
  req,
  registrationId,
}: {
  approvers: { email: string }[]
  eventTitle: string
  guestName: string
  locationName: string
  payload: Payload
  /**
   * The request of the write the email reports; inside its transaction, the
   * email waits for the commit.
   */
  req?: PayloadRequest
  registrationId: number | string
}): Promise<void> => {
  if (approvers.length === 0) {
    payload.logger.warn({
      locationName,
      msg: 'reservation: no coordinators or admins found to tell of a guest with no bed',
      registrationId: String(registrationId),
    })
    return
  }

  const context = await siteEmailContext(payload, defaultLocaleOf(payload))
  const { html, text } = await renderEmail(
    <BedNeededNotification
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${REGISTRATIONS_SLUG}/${registrationId}`,
        serverURL: payload.config.serverURL,
      })}
      context={context}
      eventTitle={eventTitle}
      guestName={guestName}
      locationName={locationName}
    />,
  )
  const subject = `No bed for ${guestName} at ${eventTitle}`

  for (const approver of approvers) {
    try {
      await deliverEmail(
        payload,
        { html, subject, text, to: approver.email },
        { req },
      )
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'reservation: failed to send a no-bed notice',
        recipient: approver.email,
        registrationId: String(registrationId),
      })
    }
  }
}

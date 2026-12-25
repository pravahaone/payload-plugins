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
  formatDateTime,
  getFormattingLocale,
  getSiteCountry,
} from '@pravahaone/shared'
import { getDefaultLocale } from '@pravahaone/shared/payload'

import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

/** Formats a date and time in `locale` and the location's time zone. */
const dateTimeLabel = (iso: string, locale: string, timezone: string) =>
  formatDateTime(iso, locale, timezone)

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
  const { ActionButton, Facts, Heading, Layout, Paragraph } =
    createEmailKit(context)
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
 * Sends the review request for a new stay request to `approvers`, with a link
 * to the stay in the admin panel. Written in English, as the admin panel is,
 * with the app's name and links in its default language. A failure to reach one
 * approver is logged and the others are still sent.
 */
export const sendReservationApproverEmails = async ({
  approvers,
  guestName,
  locationName,
  payload,
  req,
  reservation,
  timezone,
}: {
  approvers: { email: string }[]
  guestName: string
  locationName: string
  payload: Payload
  /**
   * The request of the write the email reports; inside its transaction, the
   * email waits for the commit.
   */
  req?: PayloadRequest
  reservation: { endTime: string; id: number | string; startTime: string }
  /** The location's time zone, which the stay's times are written in. */
  timezone: string
}): Promise<void> => {
  if (approvers.length === 0) {
    payload.logger.warn({
      locationName,
      reservationId: String(reservation.id),
      msg: 'reservation: no coordinators or admins found to notify for this reservation',
    })
    return
  }

  const context = await buildSiteEmailContext(
    payload,
    getDefaultLocale(payload),
  )
  const english = getFormattingLocale('en', getSiteCountry(payload))

  const { html, text } = await renderEmail(
    <ApproverNotification
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${RESERVATIONS_SLUG}/${reservation.id}`,
        serverURL: payload.config.serverURL,
      })}
      checkInLabel={dateTimeLabel(reservation.startTime, english, timezone)}
      checkOutLabel={dateTimeLabel(reservation.endTime, english, timezone)}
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

/**
 * Why the bed of a guest whose event moved was not moved with it: it has dates
 * of its own, or no room is free for the new nights.
 */
export type BedNotMovedReason = 'no-room' | 'own-dates'

const BedNeededNotification = ({
  actionUrl,
  context,
  eventTitle,
  guestName,
  locationName,
  notMoved,
}: {
  actionUrl: string
  context: EmailContext
  eventTitle: string
  guestName: string
  locationName: string
  notMoved?: BedNotMovedReason
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } =
    createEmailKit(context)
  return (
    <Layout
      preview={
        notMoved
          ? `${guestName} has a bed on other days than ${eventTitle}`
          : `${guestName} is confirmed for ${eventTitle} with no bed`
      }
    >
      <Heading>
        {notMoved
          ? "A guest's bed is not on the days of the event"
          : 'A confirmed guest has no bed'}
      </Heading>
      {notMoved === 'own-dates' ? (
        <Paragraph>
          <strong>{eventTitle}</strong> is now on other days.{' '}
          <strong>{guestName}</strong> has a bed at{' '}
          <strong>{locationName}</strong> on dates that differ from the
          event&apos;s own nights, so the stay was not moved. Please check the
          dates with the guest.
        </Paragraph>
      ) : null}
      {notMoved === 'no-room' ? (
        <Paragraph>
          <strong>{eventTitle}</strong> is now on other days. No room at{' '}
          <strong>{locationName}</strong> could be given to{' '}
          <strong>{guestName}</strong> for the new nights, so the stay was not
          moved. Find a room, or tell the guest there is none.
        </Paragraph>
      ) : null}
      {notMoved ? null : (
        <Paragraph>
          <strong>{guestName}</strong> is now confirmed for{' '}
          <strong>{eventTitle}</strong> and asked for a bed, but no room at{' '}
          <strong>{locationName}</strong> is free for those nights. The
          registration stands without one. Find a room, or tell the guest there
          is none.
        </Paragraph>
      )}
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
 * registration stands, and they find the bed. With `notMoved`, tells them that
 * the event moved and the guest's bed did not. Written in English, as the admin
 * panel is, with a link to the registration in the admin panel. A failure to
 * reach one approver is logged and the others are still sent.
 */
export const sendBedNeededEmails = async ({
  approvers,
  eventTitle,
  guestName,
  locationName,
  notMoved,
  payload,
  req,
  registrationId,
}: {
  approvers: { email: string }[]
  eventTitle: string
  guestName: string
  locationName: string
  notMoved?: BedNotMovedReason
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

  const context = await buildSiteEmailContext(
    payload,
    getDefaultLocale(payload),
  )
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
      notMoved={notMoved}
    />,
  )
  const subject = notMoved
    ? `Check the stay of ${guestName} at ${eventTitle}`
    : `No bed for ${guestName} at ${eventTitle}`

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

/**
 * The plugin's document types, resolved through Payload's `GeneratedTypes`
 * augmentation: the app's generated types where it has them (this package's
 * `dev/payload-types.ts` inside it), else the fallbacks in
 * `types.fallback.ts`. Types only.
 *
 * @packageDocumentation
 */
import type { ResolveDocument } from '@pravahaone/shared/payload'

import type {
  EventUntyped,
  Location as LocationUntyped,
  ReservationUntyped,
  RegistrationUntyped,
  StayRoomUntyped,
  StayTypeUntyped,
  UserUntyped,
  WaiverSnapshotUntyped,
} from './types.fallback'

export type Reservation = ResolveDocument<'reservations', ReservationUntyped>
export type StayRoom = ResolveDocument<'stay-rooms', StayRoomUntyped>
export type StayType = ResolveDocument<'stay-types', StayTypeUntyped>
/**
 * The app's users collection as the plugin reads a member: the name, the email,
 * the language, the addresses, the processor's customer and the public id.
 */
export type User = ResolveDocument<'users', UserUntyped>
/**
 * A generated document type without the stays fields the plugin adds when
 * `stays` is on (`Marker`), read as the plugin's fallback, which has them, so
 * an app with `stays` off still builds the stays code.
 */
type WithStays<Doc, Marker extends string, Fallback> = Marker extends keyof Doc
  ? Doc
  : Fallback

export type Event = WithStays<
  ResolveDocument<'events', EventUntyped>,
  'lodging',
  EventUntyped
>
export type EventSession = NonNullable<Event['sessions']>[number]
export type Registration = WithStays<
  ResolveDocument<'registrations', RegistrationUntyped>,
  'lodging',
  RegistrationUntyped
>
export type WaiverSnapshot = ResolveDocument<
  'waiver-snapshots',
  WaiverSnapshotUntyped
>

/**
 * A location of the app, from the location plugin where it has one, with the
 * fields this plugin adds.
 */
export type Location = ResolveDocument<'locations', LocationUntyped>

/**
 * A post that names an event (a report, or a story ahead of it), as the event's
 * page lists it.
 */
export type EventPost = { date?: string; href: string; title: string }

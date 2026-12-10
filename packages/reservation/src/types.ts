/*
 * Document types of the reservation module, resolved through Payload's
 * `GeneratedTypes` augmentation: the site's generated shape where it has
 * one (this package's `dev/payload-types.ts` inside it), the fallbacks in
 * `types.fallback.ts` where it has none. Types only: nothing here runs.
 */
import type { GeneratedTypes } from 'payload'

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

/** The site's generated type for a collection, or the module's fallback where it has none. */
type ResolveDocument<Slug extends string, Fallback> = GeneratedTypes extends {
  collections: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

export type Reservation = ResolveDocument<'reservations', ReservationUntyped>
export type StayRoom = ResolveDocument<'stay-rooms', StayRoomUntyped>
export type StayType = ResolveDocument<'stay-types', StayTypeUntyped>
/** The site's auth collection, as the module reads a member: the name, the email, the language, the addresses, the processor's customer, the public id. */
export type User = ResolveDocument<'users', UserUntyped>
/**
 * A document the site generated without the stays parts the module adds
 * where stays are on (`marker`), read as the module's fallback, which has
 * them: a site with stays off still builds the stays code.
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

/** A location of the site's, the location module's where it has one, with what this module keeps on it. */
export type Location = ResolveDocument<'locations', LocationUntyped>

/**
 * A post that names an event (a report, or a story ahead of it), as the event's
 * page lists it.
 */
export type EventPost = { date?: string; href: string; title: string }

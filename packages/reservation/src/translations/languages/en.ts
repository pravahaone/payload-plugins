import type { PluginLanguage } from '../types'

/**
 * The plugin's admin panel strings in English, under the `reservation`
 * namespace: the labels, descriptions and select options staff read on events,
 * registrations, stays and their setup, the waiver, a booking's money and the
 * check-in lists. It also replaces strings of `payload-reserve`: "Customer"
 * reads "Member", since a booking belongs to a member, and its "Guest" is the
 * contact of a booking made without an account.
 *
 * Spanish has a file with every key of this one; a language the app enables
 * without a file uses this one, and the app's own value for a key wins.
 */
export const enTranslations = {
  reservation: {
    // The strings of `payload-reserve`, as this plugin words them.
    collectionCustomer: 'Member',
    collectionCustomers: 'Members',
    fieldCustomer: 'Member',
    fieldCustomerSearch: 'Search members...',
    fieldCustomerNoResults: 'No members found',
    fieldCustomerCreateNew: 'Create new member',
    calendarUnknownCustomer: 'Unknown member',
    tooltipCustomer: 'Member:',
    detailCustomer: 'Member',
    fieldAllowGuestBookingDesc:
      'Allow bookings without a member account. "Inherit" uses the plugin-level default.',
    fieldGuestDesc:
      'Contact details for a booking made without a member account. Leave empty when a member is set.',
    errorGuestOrCustomerRequired:
      'A reservation requires either a member or guest contact information.',
    errorGuestAndCustomer:
      'A reservation cannot have both a member and guest contact information.',
    'attendance.anySessions': 'Any of its sessions',
    'attendance.oneSession': 'One of its sessions',
    'attendance.wholeEvent': 'The whole event',
    'checkIns.byDescription': 'The staff member at the desk.',
    'checkIns.groupDescription':
      'Who was checked in at the desk, per session. Written by the desk only; the status above follows these rows.',
    'checkIns.partyMemberDescription':
      'The party row’s id; empty for the registrant themselves.',
    'checkIns.sessionDescription': 'The session’s id on the event.',
    'eventField.description':
      'The event this is about, if any: a report of it, or a story ahead of it. It is listed on that event’s page.',
    'eventField.label': 'Event',
    'events.askNames': 'Ask for the name of each person',
    'events.askNamesDescription':
      'Otherwise a registration gives only how many adults and minors come. Names are always asked where the event has a waiver or lodging.',
    'events.countMinors': 'Count minors toward capacity',
    'events.countMinorsDescription':
      'Off, a minor takes no seat; the registrations still show how many minors come, for meals.',
    'events.partyLabel': 'Party',
    'events.attendanceDescription':
      'Choose how many sessions one registration covers: all of them, as many as the guest likes, or only one.',
    'events.cancelledDescription':
      'The event is called off. Its page stays up and says so, calendars that subscribed are told, and no new registration is taken.',
    'events.capacityNeeded':
      'Give the session “{{session}}” a capacity: the event takes registrations.',
    'events.capacityHeld':
      'The session “{{session}}” keeps its capacity while registrations ({{count}}) hold or wait for a place at it.',
    'events.sessionHeld':
      'Registrations ({{count}}) still name the session “{{session}}”, so it cannot be removed: change or cancel them first.',
    'events.capacityDescription':
      'People, the requester and party counted; minors too unless the event says not to count them. Needed while the event takes registrations.',
    'events.collectionDescription':
      'Something people register for. One row per event, one session per day or slot it runs, each with its own capacity.',
    'events.deleteRefused':
      'This event has registrations ({{count}}), which cannot be kept without it. Call it off instead, which cancels them and tells each guest, or delete its registrations first.',
    'events.locationDeleteRefused':
      'Events ({{count}}) are held at this location, so it cannot be deleted: move them to another location or delete them first.',
    'events.locationDescription':
      'Which site organizes it, whose clock its sessions keep. It is held there unless a venue below says where.',
    'events.venueDescription':
      'Where it is held, in words, as its page and its messages say it: a hall, an address. With a site above, the event is held here and the site is named as its organizer; without one, this alone says where.',
    'events.heroImageDescription': 'Shown at the top of the event’s page.',
    'events.linksDescription':
      'Links the ticket and the confirmation carry: house rules, directions, a program.',
    'events.lodgingDescription':
      'A bed at the event’s location for guests who need one. A confirmed registration that asks for lodging gets a stay reservation, pending until a coordinator allocates a room; a registration on the waitlist gets its stay when it is confirmed.',
    'events.lodgingPricingDescription':
      'What the bed costs with this event, overriding the stay type’s own price; inherit to charge the stay type’s.',
    'events.nightsDescription':
      'Choose whether guests may change the dates of their stay. The event’s nights run from the day of a guest’s first session to the check-out day below. A changed stay cannot end before the guest’s first session or start after their last one.',
    'events.lastNight': 'Check-out',
    'events.lastNightDescription':
      'Choose when a guest’s stay ends. A guest who attends on only one day always stays one night. A change here applies to new registrations only. If you move a session to another day, check the stays already booked yourself.',
    'events.pricingDescription':
      'What a registration costs. Amounts are whole numbers in the smallest unit of the currency: 2500 is 25.00. Per person counts the requester and the party.',
    'events.registrationOpensAt': 'Registration opens',
    'events.registrationClosesAt': 'Registration closes',
    'events.allDay': 'All day',
    'events.allDayDescription':
      'A session of one or more whole days, with no hours.',
    'events.firstDay': 'First day',
    'events.lastDay': 'Last day',
    'events.lastDayDescription': 'Leave empty for one day.',
    'events.lastDayTooEarly': 'The last day must not be before the first day.',
    'events.registrationClosesTooEarly':
      'Registration must close after it opens.',
    'events.registrationWindowDescription':
      'Use these to open or close registration at a set time. Leave one empty for no limit on that side. The box above must also be ticked.',
    'events.registrationOpenDescription':
      'Tick to take registrations. When it is not ticked, the page stays up and no new registration is taken; existing ones stand.',
    'events.checkInStaffLabel': 'Front desk staff',
    'events.checkInStaffDescription':
      'Who checks people in at this event, by name, among those who have the Front desk role at its location. Empty: all of them. The location’s event coordinators and staff who manage bookings check people in whatever this list says.',
    'events.largestPartyDescription':
      'The most people one registration may bring, the registrant included. Empty: the site’s own limit, if it sets one. A member is refused past it; the desk may go over it with a reason, which is recorded.',
    'events.waiverDescription':
      'The waiver its guests accept, where the event asks one; left empty, its location’s. Its wording is frozen the first time anyone accepts it, and cannot be changed after; new terms are a new event.',
    'events.waiverNeeded':
      'This event asks a waiver: name one here or on its location.',
    'events.waiverRuleDescription':
      'Whether its guests are asked to accept a waiver: Ask a waiver, or Ask none. Left empty, it follows its location, and asks one where a waiver is named here or there.',
    'events.checkInOpensMinutesBefore': 'Check-in opens (minutes before)',
    'events.checkInOpensMinutesBeforeDescription':
      'How long before each session the desk may start checking people in. Empty: the site’s own window, an hour unless it sets another.',
    'events.reminderHoursBeforeDescription':
      'How many hours before the first session a registration is sent its reminder: 24 for a day before, 168 for a week before. Leave empty to use the site’s setting.',
    'events.selfServiceDeadlineHoursDescription':
      'Overrides the self-service edit/cancel deadline for this event’s registrations. Leave empty to inherit the location’s override, or the app-wide default if neither is set.',
    'events.sessionPlaceDescription':
      'Where this session happens when it is not where the rest of the event is: a hall, a room, another address. Shown with the session on the event’s page, in its messages and in calendars; empty means the event’s location.',
    'events.sessionLabelDescription':
      'Shown to members choosing sessions: "Friday evening", "Saturday, full day".',
    'events.sessionsDescription':
      'One row per day or slot the event runs. A single-day event has one. Each has its own capacity, counted in people. Times are on the location’s clock: a new row’s time keeps its clock time in the location’s zone, and a zone chosen on a saved row reads the time in that zone.',
    'events.stayTypesDescription':
      'The stay types a guest may book with this event. Leave empty to offer the first active stay type.',
    'events.tabEvent': 'Event',
    'events.tabLodging': 'Lodging',
    'events.tabPricing': 'Pricing',
    'events.tabSessions': 'Sessions',
    'events.tabTerms': 'Terms',
    group: 'Events',
    'hostedGuest.addressDescription':
      'Contact address, as the guest gave it. Entered here, looked up nowhere.',
    'hostedGuest.bookedByDescription':
      'Stamped when the booking is made; never edited.',
    'hostedGuest.emailDescription':
      'With no email address, this guest gets no email: no ticket, no reminder and no payment reminder.',
    'hostedGuest.groupDescription':
      'A guest staff host, with no account: set this or the member, never both. The guest gets one confirmation with the details and a calendar file, and no link; staff handle every change.',
    'hostedGuest.honorificDescription':
      'How the guest is addressed: Dr, Revd, Prof.',
    'hostedGuest.localeDescription':
      'The site language the guest’s confirmation is sent in; empty for the site’s default.',
    'hostedGuest.notesDescription': 'Staff’s notes on hosting this guest.',
    'lodgingNights.extendable': 'The guest may change the dates',
    'lodgingNights.fixed': 'The event’s nights only',
    'lodgingLastNight.after': 'The day after the last session',
    'lodgingLastNight.before': 'The day of the last session',
    'lodgingOffers.none': 'No lodging',
    'lodgingOffers.optional': 'Optional: a guest may ask for a bed',
    'lodgingOffers.required': 'Required: every guest stays',
    /**
     * The admin panel controls on a registration and an event, used by the
     * client components.
     */
    'panel.addGuest': 'Add a guest',
    'panel.adult': 'Adult',
    'panel.approveOverCapacity': 'Approve over capacity',
    'panel.attendedWhole': 'Attended as a whole; every session is included.',
    'panel.bed': 'bed',
    'panel.changeDescription':
      'Capacity is checked and the price re-quoted; a change that goes over needs a reason, which is recorded on the registration. To give more than one session of a one-session event, tick "Give more than one session" and type the reason.',
    'panel.changeHeading': 'Change this registration',
    'panel.couldNotLoad': 'Could not load the registration.',
    'panel.couldNotReach': 'Could not reach the server. Try again.',
    'panel.failed': 'Failed ({{status}}).',
    'panel.minor': 'Minor',
    'panel.party': 'Party ({{count}} including the registrant)',
    'panel.reason': 'Reason',
    'panel.reasonPlaceholder':
      'Needed to go over the event’s limits on capacity, party or sessions',
    'panel.reportTitle': 'Report: {{title}}',
    'panel.saved':
      'Saved. The registration is now {{status}}. Reload this page to see the record.',
    'panel.sessions': 'Sessions',
    'panel.severalSessions': 'Give more than one session',
    'panel.writeReport': 'Write the report',
    'party.accountDescription':
      "The guest's own account, where the member picked a person related to them. The guest then sees this booking under their own bookings. Set or clear it to correct a link.",
    'party.accountLabel': 'Linked account',
    'party.adultFrom': 'Adult ({{age}}+)',
    'party.ageGroupLabel': 'Age group',
    'party.description':
      'Everyone accompanying the requester on this booking - the requester themselves is tracked separately and should not be repeated here.',
    'party.genderLabel': 'Gender',
    'party.minorUnder': 'Minor (under {{age}})',
    'party.nameLabel': 'Full name',
    'party.requesterGenderDescription':
      'The gender of the person the booking is for, asked only where it includes lodging, for room allocation.',
    'party.requesterGenderLabel': 'Gender of the person booking',
    'payment.amountAgreedDescription':
      'What the guest agreed to pay, at booking or as staff changed it.',
    'payment.amountPaidDescription':
      'What has been paid: the sum of the payments below, derived on every save.',
    'payment.declaredMethodDescription':
      'Settled on arrival: how the guest said they will pay, if they said. It chooses which payment instructions they are shown and tells staff what to expect; it records no payment.',
    'payment.discountReasonDescription':
      'Why the agreed amount differs from the price: the audit trail of a staff discount.',
    'payment.donationDescription':
      'A donation the guest added beside the price, in the smallest currency unit: never part of the agreed amount. Charged with the first online payment and recorded with its own receipt.',
    'payment.donationPaidDescription':
      'Set when the donation was paid and handed to the donation ledger; it is not charged again.',
    'payment.entriesDescription':
      'One row per payment: the processor writes its own, the desk and the payments inbox add theirs, and staff may add one by hand. The amount paid is their sum.',
    'payment.groupDescription':
      'The booking’s money. Amounts are whole numbers in the smallest unit of the currency. A discount is a change to the agreed amount with its reason.',
    'payment.reminderSentAtDescription':
      'When the payment reminder went, so it goes once.',
    'payment.settlementDescription':
      'Copied from the price when the booking was made.',
    'payment.statusDescription': 'Derived on every save.',
    'payment.reportDescription':
      'The payment the member says they sent by Zelle or check, while it waits for the bank: the status reads Reported and no reminder goes. It is settled when the bank’s row is allocated or the check is recorded as received.',
    'payment.statuses.due': 'Due',
    'payment.statuses.none': 'Nothing to pay',
    'payment.statuses.paid': 'Paid',
    'payment.statuses.processing': 'Processing',
    'payment.statuses.reported': 'Reported',
    'payment.processingPaymentIdDescription':
      'The processor’s id for a payment by a method that settles later (a bank debit), while it is in flight: the status reads Processing, and nothing asks for the money again until the processor says it cleared or was returned.',
    'payment.processorLabel': 'Processor',
    'payment.processorStripe': 'Stripe',
    'pricing.amountDescription':
      'The fixed amount, or the suggested one where the guest chooses.',
    'pricing.currencyDescription': 'ISO 4217, lowercase, as Stripe spells it.',
    'pricing.maximumDescription': 'The most a guest may choose on the scale.',
    'pricing.minimumDescription':
      'The least a guest may choose; empty allows zero.',
    'pricing.modes.fixed': 'Fixed amount',
    'pricing.modes.free': 'Free',
    'pricing.modes.inherit': 'Inherit the stay type’s price',
    'pricing.modes.sliding':
      'Sliding scale: the guest chooses between a minimum and a maximum',
    'pricing.modes.suggested':
      'Suggested amount: the guest chooses, zero allowed unless a minimum is set',
    'pricing.invitesDonationDescription':
      'Paid now: the guest may add a donation beside the price, charged on the same Stripe page and recorded for the location, with its own receipt. The price itself stays the booking’s.',
    'pricing.paymentReminderDaysDescription':
      'Settled on arrival: how many days before the start a booking still owing is reminded, with how to pay. Empty sends no reminder. Nothing is ever canceled for being unpaid.',
    'pricing.requiresStaffConfirmationDescription':
      'Settled on arrival: a registration that owes something waits, holding no place, until a member of staff confirms it or its payment arrives. For an event whose places are scarce. Off, a registration that fits is confirmed at once.',
    'pricing.onlineNotConfigured':
      'Online payment is not configured for this app; choose on arrival.',
    'pricing.settlementDescription':
      'When the money moves. Now needs Stripe configured for the app.',
    'pricing.settlements.now': 'Now: paid on a Stripe-hosted page when booking',
    'pricing.settlements.onArrival': 'On arrival: settled by staff at the desk',
    'pricing.units.perParty': 'Per party',
    'pricing.units.perPartyPerNight': 'Per party per night',
    'pricing.units.perPartyPerSession': 'Per party per session',
    'pricing.units.perPerson': 'Per person',
    'pricing.units.perPersonPerNight': 'Per person per night',
    'pricing.units.perPersonPerSession': 'Per person per session',
    'purposes.eventAttendance': 'Event attendance',
    'purposes.familyVisit': 'Family visit',
    'purposes.other': 'Other',
    'purposes.personalRetreat': 'Personal retreat',
    'purposes.volunteerWork': 'Volunteering / work visit',
    'registrations.approveCancelled':
      'This registration is canceled; the guest registers again instead.',
    'registrations.approveConfirmed': 'This registration is already confirmed.',
    'registrations.changedSinceOpened':
      'This registration changed since you opened it. Reload and try again.',
    'registrations.chosenAmountDescription':
      'The guest’s amount per unit for the bed on a sliding scale, in the smallest unit; empty for a fixed or free price.',
    'registrations.collectionDescription':
      'A member’s registration for an event. Its sessions and party change through the change action below, which checks capacity and the price and records a reason when staff go over; confirm one over capacity with the approve action there. A status set to confirmed by hand is refused when the party does not fit, and records nothing; a hand-edited party or sessions is refused, and so is a change of event. Cancel a registration rather than delete it: a deletion tells nobody and lets nobody in from the waitlist.',
    'registrations.confirmOverCapacity':
      'This registration does not fit: a session it asks for has no room for its party. Keep its status, or approve it over capacity with a reason.',
    'registrations.createOverCapacity':
      'This registration does not fit: a session it asks for has no room for its party. Save it as waitlisted, then approve it over capacity with a reason.',
    'registrations.customerDescription':
      'The member registering; empty for a hosted guest.',
    'registrations.customerLabel': 'Member',
    'registrations.checkInCodeLabel': 'Desk code',
    'registrations.checkInCodeDescription':
      'Six characters the desk types when the QR cannot be scanned; unique within the event.',
    'bookings.deleteRefused':
      'This booking has a payment recorded, so it cannot be deleted. Cancel it, and refund it where money is owed back.',
    'registrations.eventFixed':
      'A registration stays with its event. Cancel it, then register the guest for the other event.',
    'registrations.endTimeDescription': 'The latest session attended; derived.',
    'registrations.guestCountDescription':
      'Derived from the party list above: this requester and everyone listed. Not edited by hand.',
    'registrations.lodgingDescription':
      'The bed asked for, when the event offers one. The nights are the event’s unless it lets the guest change the dates. The linked stay is created when the registration is confirmed, under the event’s waiver.',
    'registrations.needsBedDescription':
      'Whether this guest stays at the event. Only read when the event offers lodging and the registration asks for it.',
    'registrations.overrideDescription':
      'Who recorded the reason, when, and how full each session asked for was at that moment: the seats already held against its capacity. Empty when the waitlist promoted it.',
    'registrations.overrideReasonDescription':
      'Set when staff let this registration go over the event’s limit on capacity, party or sessions, or when the waitlist promoted it; empty for an ordinary registration.',
    'registrations.publicIdDescription':
      'The visible half of the ticket code, derived from the id once the row exists. Not guaranteed unique; the code’s tag disambiguates.',
    'registrations.reminderSentAtDescription':
      'When the reminder before the event went out.',
    'registrations.reservationDescription':
      'The stay this registration booked, when it asked for a bed and was confirmed. Its status is the bed’s; this registration’s is the seat’s.',
    'registrations.sessionDescription': 'The session’s id on the event.',
    'registrations.sessionsDescription':
      'Which of the event’s sessions this registration attends. The times are copied from the event when the registration is made.',
    'registrations.startTimeDescription':
      'The earliest session attended; derived.',
    'registrations.ticketCodeDescription':
      'The ticket code, computed from the id on every read; what the QR encodes.',
    'registrations.vouchDescription':
      'Set when a registration that waited for staff confirmation was confirmed: by a person’s word, or by the payment that settled it.',
    'statuses.attended': 'Attended',
    'statuses.cancelled': 'Canceled',
    'statuses.confirmed': 'Confirmed',
    'statuses.pending': 'Pending',
    'statuses.waitlisted': 'Waitlisted',
    'stays.accountDeleteRefused':
      'This account has stays ({{count}}) that still hold a room for nights to come. Cancel them first, so the rooms are freed and their guests are told.',
    'stays.changedSinceOpened':
      'This reservation changed since you opened it. Reload and try again.',
    'stays.coordinatorDescription':
      'Staff member handling this reservation once approved. Assigned by staff; it grants nothing: whoever holds Stay coordinator at this location confirms a stay here.',
    'stays.guestCountDescription':
      'Derived from the party list below: this requester and everyone listed. Not edited by hand.',
    'stays.guestDescription':
      'A guest staff host, with no account: set this or the member, never both. The guest gets one confirmation with the details and a calendar file, and no link; staff handle every change.',
    'stays.locationSelfServiceDeadlineHoursDescription':
      'Overrides the app’s self-service edit and cancel deadline for reservations and registrations at this location. Leave empty for the app’s. An event’s own override takes precedence over this one when both are set.',
    'stays.purposeDescription': 'Why the guest is staying.',
    'stays.purposeOtherDescription':
      'Free text, read only when the purpose is Other.',
    'stays.referenceDescription':
      'Someone who can be contacted to verify the guest: name and how to reach them (phone or email), in one field.',
    'stays.referenceLabel': 'Reference person',
    'stays.reservation': 'Reservation',
    'stays.reservations': 'Reservations',
    'stays.room': 'Room',
    'stays.roomLocationDescription':
      'Which site this room belongs to. Decides who may confirm a reservation here.',
    'stays.rooms': 'Rooms',
    'stays.registrationDescription':
      'The event registration this stay was booked with, when it was. Its self-service deadline is then the event’s; canceling the registration cancels this stay, canceling this stay alone leaves the registration as attendance without a bed.',
    'stays.stayLocationDescription':
      'The location of the room assigned, kept on the stay so its guest can read where it is. Follows the room.',
    'stays.staySchedule': 'Stay Schedule',
    'stays.staySchedules': 'Stay Schedules',
    'stays.stayType': 'Stay Type',
    'stays.stayTypePricingDescription':
      'The amount asked to help cover the costs of a stay of this type. It is not a donation; anything a guest pays beyond it is a donation, with its own receipt. Amounts are whole numbers in the smallest unit of the currency. Per night multiplies by the nights booked; per person counts the requester and the party.',
    'stays.nightValueDescription':
      'The good-faith estimate of what a night of this stay is worth, counted as the price is (per person or per party), in the smallest unit of the price’s currency: 5000 is 50.00. Staff only. A donation paid with a stay says on its receipt what the stay is estimated to be worth. Ask your tax adviser how to set it.',
    'stays.stayTypeWaiverDescription':
      'The waiver a guest accepts for a stay of this type, where one is asked; left empty, its location’s. Its wording is frozen onto each stay when it is requested.',
    'stays.stayTypeWaiverRuleDescription':
      'Whether a stay of this type asks a waiver: Ask a waiver, or Ask none. A location’s own setting outranks it; left empty, a stay asks one where a waiver is named here or on its location.',
    'stays.locationWaiverDescription':
      'The waiver its events and stay types ask where they name none of their own.',
    'stays.locationWaiverRuleDescription':
      'Whether what is booked here asks a waiver: Ask a waiver, or Ask none. It outranks a stay type’s setting, and an event’s own outranks it; left empty, a waiver is asked where one is named.',
    'stays.stayTypes': 'Stay Types',
    'stays.travelNotesDescription':
      'Free-form travel notes (flight details, arrival time, etc).',
    'stays.waiverAcceptedAtDescription': 'Stamped when the waiver is accepted.',
    'stays.guestContactDescription':
      'Whom guests staying here are told to ask: a person or a shared mailbox. Given in every stay’s confirmation, unless the stay names its own coordinator, whose name, email and phone are given instead. Never shown on the site’s pages.',
    'stays.freeStayDescription':
      'This stay costs nothing: its guest stays without charge (the “Stays without charge” role), for the whole party. Set when the stay is requested.',
    'stays.stayTypeDurationDescription':
      'The shortest stay of this type, in minutes: 1440 is a night. A stay ends when its guest says, up to the longest stay the site allows.',
    'stays.checkedInAtDescription':
      'When the guest arrived, as the house desk recorded it.',
    'stays.checkedInByDescription':
      'Who checked the guest in at the house desk.',
    'stays.checkedOutAtDescription':
      'When the guest left: stamped by the house desk, or when the stay is marked completed.',
    'stays.checkedOutByDescription':
      'Who checked the guest out, or marked the stay completed.',
    'stays.waiverAcceptedByDescription':
      'Who turned the waiver on: the guest themselves, or for a hosted stay the staff member acknowledging the stay terms on their behalf.',
    'stays.waiverAcceptedDescription':
      'Required before a reservation that asks a waiver can be confirmed. A pending request exists before the waiver step, so this is not required at the field level.',
    'waiver.acceptedByDescription':
      'The guest, or for a hosted booking the staff member acknowledging the terms on their behalf.',
    'waiver.groupDescription':
      'The guest’s acceptance of the event’s waiver. Required to register where the event asks one; the stamps say what was accepted, when and by whom.',
    'waiver.ruleAsk': 'Ask a waiver',
    'waiver.ruleNone': 'Ask none',
    'waiver.hashDescription':
      'The hash of the event’s frozen waiver at acceptance.',
    'waiver.localeDescription': 'The site language the waiver was read in.',
    'waiver.snapshotDescription':
      'The waiver as frozen when this booking was placed: what the guest accepted.',
    'waiver.wordingDescription': 'The frozen wording the hash is over.',
    'waiverSnapshots.collectionDescription':
      'The wording of a waiver as frozen at the first booking against it. What registrants accepted; never edited.',
    'waiverSnapshots.contentDescription':
      'The title and body per locale, as frozen.',
    'waiverSnapshots.documentDescription':
      'The legal document this was frozen from. Always set when frozen; cleared if that document is ever deleted, since the wording here is the record and outlives it.',
    'waiverSnapshots.eventDescription':
      'The event this wording was frozen for, when it was one.',
    'waiverSnapshots.hashDescription':
      'SHA-256 over the frozen content; each acceptance records it.',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}

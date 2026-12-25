import type { PluginLanguage } from '../types'

/**
 * The admin panel's strings for the location plugin, under the `location`
 * namespace: what a staff member reads on the plugin's collections, the
 * header block and the `location` relationship — labels, descriptions, the
 * options of a select. Spanish has a file of its own with every key of this
 * one; a language the app enables without one takes this one, and the app's
 * own value for a key wins.
 */
export const enTranslations = {
  location: {
    activities: 'Activities',
    activitiesDescription:
      'What recurs at a location with no end: a daily class, a weekly meeting, a monthly program. A one-off is an event. For days the activity is not held, use “Days off”.',
    activity: 'Activity',
    activityAttendance: 'Attended',
    activityDayOff: 'Day',
    activityDayOffNote: 'Note (not shown on the site)',
    activityDaysOff: 'Days off',
    activityDaysOffDescription:
      'Add the days the activity is not held, such as a holiday. The schedule leaves them out.',
    activityDescription: 'Description',
    activityHowToJoin: 'How to join',
    activityHowToJoinDescription:
      'What someone new should know: come early, the door to use, the call to join online.',
    activityLastDayTooEarly: 'The last day must not be before the first day.',
    activityLeaders: 'Led by',
    activityLink: 'Link',
    activityLinkDescription:
      'Where to join online, or a page that says more. Optional.',
    activityLocation: 'Location',
    activityRepeats: 'Repeats',
    activitySeasonBoth:
      'Give both months of the season, or neither for every month.',
    activityTimeRequired: 'Give the time it starts.',
    activityTimes: 'Times',
    activityTimesDescription:
      'As the location’s clock reads them. A row may hold in some months only, so a time that moves with the season is two rows: 18:00 from November to April, 19:00 from May to October.',
    attendanceBoth: 'In person and online',
    attendanceInPerson: 'In person',
    attendanceOnline: 'Online',
    'phone.labelUnique': 'Another number already has this label.',
    'phone.onePrimary': 'Only one number can be marked primary.',
    'phone.primary': 'Primary',
    'phone.primaryDescription':
      'The one used when only one number can be shown.',
    repeatsDay: 'Weekday',
    repeatsDays: 'Days',
    repeatsDaysRequired: 'Pick the days it is held on.',
    repeatsMonthly: 'Monthly',
    repeatsMonthlyRequired: 'Pick which weekday of the month it is held on.',
    repeatsWeek: 'Which',
    repeatsWeekly: 'Weekly',
    seasonDayDescription:
      'Use these when a row begins or ends on an exact date, such as a class that ends on 14 August. Each date includes its year: after the last day, the schedule no longer shows the row until you change the date.',
    seasonFirstDay: 'First day',
    seasonFrom: 'From',
    seasonLastDay: 'Last day',
    seasonUntil: 'Until',
    timeEnd: 'Ends',
    timeStart: 'Starts',
    'weeks.first': 'First',
    'weeks.fourth': 'Fourth',
    'weeks.last': 'Last',
    'weeks.second': 'Second',
    'weeks.third': 'Third',
    acknowledgmentDescription:
      'What a receipt and an annual letter say of goods or services given in return. Left empty, the 501(c)(3) sentence where that is the status, and nothing otherwise.',
    activeDescription:
      'An inactive location is kept for its history and appears nowhere: not in the footer, not in any picker, and its landing page is gone.',
    address: 'Address',
    addressDescription:
      'This location\'s physical address. Its map place ids feed the landing page\'s "Get Directions" link.',
    alternateNameDescription:
      'What people call it, where that differs from the name: “the main hall”, “the old library”.',
    containedInPlaceDescription:
      'The larger place it is officially in, where the postal city does not say it: a neighborhood, a campus, a township.',
    deleteRefused:
      'This location cannot be deleted while records that need it still name it: {{dependents}}. Move them to another location, or delete them, first.',
    descriptionDescription:
      "Shown on this location's own landing page. Short and public-facing. Not the place for internal notes.",
    group: 'Locations',
    heroImageDescription: "Shown at the top of this location's landing page.",
    hoursDescription:
      'When it is open. A row names the days it covers and the hours; a note says what the row is for (“Main hall”, “Shop”, “By appointment”).',
    legalEntitiesDescription:
      'Who, in law, receives the money: the name, tax ID, address and signatory that receipts and annual letters print. A location names the legal entity it belongs to; a location that names none belongs to the main location’s.',
    legalEntityDescription:
      'The legal entity this location belongs to: whose name and tax ID a receipt for money received here prints. Left empty, the main location’s.',
    legalNameDescription:
      "The legal name as it appears on IRS filings (e.g. Form 990) or the determination letter. May differ from the site's display name.",
    locationHeader: 'Location header',
    locationHeaderLocationDescription:
      'The location whose address, phones, hours and contact card this shows.',
    locationHeaders: 'Location headers',
    locationLabel: 'Location',
    locationOptionalDescription:
      "The physical location this is associated with, if any. Shown on that location's own landing page.",
    locationRequiredDescription: 'The physical location this belongs to.',
    locationsDescription:
      'The places the organization operates from. Each active location has its own landing page and a footer link.',
    mailingAddressDescription: "The mailing address on a letter's letterhead.",
    emailDescription:
      'Where this location is written to: the address a contact form sends to when it is routed here. Read by staff; not shown on the site.',
    formRouteLocationDescription:
      'Or a location, written to at its own address, so a change of address is made once, on the location.',
    mainDescription:
      'The main location: what a donation belongs to when nothing says otherwise, whose legal entity a location without its own belongs to, and where the store is run from. Exactly one location is main; marking this one takes the mark off the other.',
    pagesDescription:
      'The pages about this location. Where the pages beneath /locations are the editors’, the one whose slug is this location’s is its landing page; a location with none here has no page yet.',
    phonesDescription:
      "Phone numbers for this location: a main line, a coordinator's direct line, an after-hours line, etc. Each renders as a tel: link on the landing page.",
    religiousBenefitsOnly:
      'What a donor receives is intangible religious benefits only',
    religiousBenefitsOnlyDescription:
      'For a religious organization: a receipt then says no goods or services were provided except intangible religious benefits. Left off, that none were provided.',
    signatoryNameDescription: 'Printed beneath the signature, e.g. "Jane Doe".',
    signatoryTitleDescription:
      'Printed beneath the name, e.g. "Executive Director".',
    signature: 'Signature',
    signatureDescription:
      "The authorized signatory's signature image, composited into each receipt's and letter's stamp.",
    taxIdDescription:
      'The tax ID the organization is registered under, as receipts print it. For an entity in the United States, its EIN, such as 12-3456789.',
    taxIdInvalidUs:
      'A tax ID in the United States is an EIN, in the form 12-3456789.',
    taxStatementDescription:
      'The organization’s own sentence about its tax status, per language, for the donate page and the receipt. Where it is written it is what the site says; for 501(c)(3) it may be left empty and the site words it. An organization exempt under another clause, or in another country, writes its own here.',
    taxStatusDescription:
      'What the organization is in tax law. Left empty, the site says nothing of it. The wording is a legal claim: have the organization’s counsel read what the site then prints.',
    taxStatusOther: 'Something else: say it in your own words',
    taxStatusUs501c3: 'United States: 501(c)(3)',
    timezoneDescription:
      'The time zone this place keeps: its events, stays and opening hours are written in it wherever they are shown, whoever reads them. A new place starts in the site’s own zone. Once saved, only a superuser corrects it, and every session at the place keeps its clock time in the corrected zone.',
    timezoneRequired: 'A place keeps time in a zone: choose one.',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}

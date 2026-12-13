import type { PluginLanguage } from '../types'

/**
 * The plugin's admin panel strings in English, under the `donation`
 * namespace: the labels, descriptions and select options of its collections.
 * A language the app enables without a file of its own takes these, and the
 * app's own value for a key wins.
 */
export const enTranslations = {
  donation: {
    group: 'Donations',
    donor: 'Donor',
    'currencies.cad': 'CAD',
    'currencies.eur': 'EUR',
    'currencies.gbp': 'GBP',
    'currencies.usd': 'USD',
    'donations.amountDescription':
      'In the smallest unit of the currency: cents for EUR, so €25.00 is 2500. The processor’s own convention, so a card donation’s row copies its amount and no total is summed in euros.',
    'donations.changedSinceOpened':
      'This donation changed since you opened it. Reload and try again.',
    'donations.collectionDescription':
      'One row per donation, never a rolled-up total. A card donation arrives from the processor; every other one (a check, cash, a transfer) is entered here by staff, one at a time.',
    'donations.coveredFeeDescription':
      'Of the amount, what the donor added to cover the processor’s fee, in the same unit. Part of the donation and of its receipt; kept apart only for reporting.',
    'donations.coveredFeeNotBelowAmount':
      'The covered fee must be less than the amount.',
    'donations.currencyDescription':
      'ISO 4217, lowercase, as the processor writes it.',
    'donations.deleteRefused':
      'This donation was paid or a receipt was sent, so it cannot be deleted. Correct it, or record a refund.',
    'donations.donatedAtDescription':
      'The date the donation was made, not the date it was entered. The annual letter counts by this date.',
    'donations.donorDescription':
      'The account the donation is linked to, where the donor has one. A guest donates with none; the email and name are the record either way.',
    'donations.emailDescription':
      'Where the donor’s receipts are sent. Taken from the account when one is chosen and this is left empty.',
    'donations.enteredByDescription':
      'Set from the signed-in staff member. Empty for a donation the processor recorded.',
    'donations.externalReferenceDescription':
      'Whatever is on hand: the processor’s payment id, a check number, a transfer’s confirmation.',
    'donations.methodDescription':
      'From the payment plugin’s one list of payment methods, so a donation read from a bank export matches one typed in. The method is the instrument, never the processor: a donation the processor took is recorded as what paid it (a card or a wallet over one, a bank debit, PayPal, or other) and its reference is the processor’s id. Every other donation is recorded here by a person.',
    'donations.processorMethodDescription':
      'How the processor names the instrument (link, us_bank_account, cashapp), for a donation the processor took; its own record is found by the reference.',
    'donations.processorReferenceDescription':
      'The processor’s id for the charge this donation records, set when the processor took it. One donation per charge, so an event the processor delivers twice records nothing twice.',
    'donations.givenWithDescription':
      'What the gift was given beside, when it came in another payment: a registration or a stay, whose price is not part of it.',
    'donations.givenWithValueDescription':
      'What that is estimated to be worth, as the module it came with values it (a stay type’s value of a night), in the smallest unit of the currency. The receipt says so.',
    'donations.noteDescription': 'Staff only; never shown to the donor.',
    'donations.nameDescription':
      'The donor’s name, as their receipts greet them. Taken from the account when one is chosen and this is left empty.',
    'donations.preferredLocaleDescription':
      'The language the donor donated in, which their mail is in where their account says none.',
    'donations.publicIdDescription':
      'The reference a donation is known by outside the system, derived once the row exists. Not unique on its own, and never edited.',
    'donations.receiptSentDescription':
      'Whether a receipt email has gone out for this donation. Set for a donation the processor recorded; a donation entered by hand stays unsent until staff send one, so entering years of history sends nobody a receipt.',
    'donations.refundedAmountDescription':
      'Of the amount, what went back to the donor, in the same unit. The processor sets it when the whole of the payment is refunded, or a part of a payment that paid for this donation alone; enter it for any other, such as a check returned in part. The receipt and the annual letter count the amount less this.',
    'donations.statusCompleted': 'Completed',
    'donations.statusDescription':
      'A donation entered by hand is completed by construction; the processor reports a refund, a dispute or a failure. A disputed donation is one the donor’s bank has taken back: it has no receipt and is in no letter.',
    'donations.statusDisputed': 'Disputed',
    'donations.statusFailed': 'Failed',
    'donations.statusRefunded': 'Refunded',
    'donations.timeZoneDescription':
      'Where the donation was made, as a time zone (Europe/Madrid): the receipt and the annual letter date it by the day there. The donor’s own when they donated online; the location’s for one taken in person or entered here, when left empty.',
    'giving.linkHttps': 'A link starts with https://',
    'giving.platformNeedsLink': 'A giving platform needs its link.',
    'giving.contactDescription': 'Whom to ask: an email address or a phone.',
    'giving.introductionDescription':
      'A few words of the organization’s own at the top of the give page, per language. The only free text on it: everything else the site words itself.',
    'giving.kindBequest': 'A donation in a will',
    'giving.kindEmployerMatching': 'Employer matching',
    'giving.kindGivingPlatform': 'A giving platform (PayPal Giving Fund)',
    'giving.kindSecurities': 'Stock and securities',
    'giving.linkLocationDescription':
      'The location whose donations go to this link.',
    'giving.nameDescription':
      'The platform’s name: where the organization is listed for matching (Benevity), or the giving platform (left empty, PayPal Giving Fund).',
    'giving.noteDescription': 'One short remark of your own, per language.',
    'giving.paypalByLocationDescription':
      'Where a location has a PayPal button of its own, a donation for that location is sent to it; every other donation to the PayPal row above.',
    'giving.paypalLink': 'PayPal link',
    'giving.processingFee': 'Processing fee a donor may cover',
    'giving.processingFeeDescription':
      'The give page offers a donor giving by card or bank account a box, unticked, to add the processor’s fee so the whole of their gift arrives. What they add is part of their donation and of its receipt. Enter your card rates as the processor’s dashboard shows them: a nonprofit rate once it is granted.',
    'giving.processingFeeFixed': 'Fixed amount per charge',
    'giving.processingFeeFixedDescription':
      'In the smallest unit of the currency: 30 for £0.30.',
    'giving.processingFeeOffered': 'Offer donors to cover the fee',
    'giving.processingFeePercent': 'Percent of each charge',
    'giving.processingFeePercentDescription': '2.9 for 2.9%.',
    'giving.processingFeeRecurringPercent': 'Percent more on a monthly gift',
    'giving.processingFeeRecurringPercentDescription':
      'What the processor takes on top for a recurring charge: Stripe Billing’s 0.7%.',
    'giving.paypalLinks': 'PayPal links by location',
    'giving.way': 'Way to give',
    'giving.ways': 'Other ways to give',
    'giving.waysDescription':
      'Ways to give that are not ways to pay. Shown on the give page after the ways to pay above that are offered for donations.',
    'location.description':
      'The location this donation is for: its revenue is that location’s, and its receipt prints that location’s legal entity. Left empty, the main location.',
    'receipt.byDonorAdvisedFund': 'A donor-advised fund',
    'receipt.byGivingPlatform': 'A giving platform (PayPal Giving Fund)',
    'receipt.byOrganization': 'The organization',
    'receipt.entityDescription':
      'Which of our legal entities receipts this donation. Left empty, the legal entity of the donation’s location. Enter what the accounting ledger says: a check payable to one entity and meant for another location’s work may be receipted by either, as the books have it.',
    'receipt.nameDescription':
      'The platform’s or the fund’s name, as the donor knows it. The donor reads it beside the donation.',
    'receipt.receiptedByDescription':
      'Who gives the donor the tax receipt. A donation that reached us through a giving platform or a donor-advised fund is receipted by them: the donor is thanked here, gets no receipt from us, and it is not a line of our annual letter.',
    'recurringDonations.amountDescription':
      'Per charge, in the smallest unit of the currency, as a donation’s amount.',
    'recurringDonations.changedSinceOpened':
      'This recurring donation changed since you opened it. Reload and try again.',
    'recurringDonations.collectionDescription':
      'What the processor knows of a recurring donation: its state and its ids, written by the processor alone. Each charge is a row of donations.',
    'recurringDonations.coveredFeeDescription':
      'Of the amount per charge, what the donor added to cover the processor’s fee.',
    'recurringDonations.donorDescription':
      'The account donating recurringly, where the donor has one.',
    'recurringDonations.intervalMonthly': 'Monthly',
    'recurringDonations.intervalYearly': 'Yearly',
    'recurringDonations.processorDescription':
      'Which processor holds the subscription. A field, so that a second processor is an added option.',
    'recurringDonations.processorStripe': 'Stripe',
    'recurringDonations.statusActive': 'Active',
    'recurringDonations.statusCanceled': 'Canceled',
    'recurringDonations.statusDescription':
      'As the processor reports it, in its own words.',
    'recurringDonations.statusIncomplete': 'Incomplete',
    'recurringDonations.statusIncompleteExpired': 'Incomplete (expired)',
    'recurringDonations.statusPastDue': 'Past due',
    'recurringDonations.statusPaused': 'Paused',
    'recurringDonations.statusTrialing': 'Trialing',
    'recurringDonations.statusUnpaid': 'Unpaid',
    'recurringDonations.processorReferenceDescription':
      'The processor’s own subscription id.',
    'recurringDonations.timeZoneDescription':
      'The time zone the donor donated from, which each charge’s receipt is dated in.',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}

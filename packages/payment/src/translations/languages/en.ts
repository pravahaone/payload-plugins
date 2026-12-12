import type { PluginLanguage } from '../types'

/**
 * The plugin's admin panel strings in English, under the `payment`
 * namespace: what a staff member reads on the payments inbox, the payer
 * pairings and the payment reports, as labels, descriptions and select
 * options. A language the app enables without a file of its own takes
 * these, and the app's own value for a key wins.
 */
export const enTranslations = {
  payment: {
    group: 'Payments',
    'bankFeed.account': '{{institution}} ••{{last4}}',
    'bankFeed.cancelled': 'Nothing was linked.',
    'bankFeed.fetchFailed':
      '{{account}}: Stripe could not fetch it from the bank at its last try, {{when}}. The inbox shows what Stripe had before.',
    'bankFeed.fetchedAt': 'Last fetched from the bank {{when}}.',
    'bankFeed.intro':
      'The organization’s own accounts, read into the inbox through Stripe every hour, pending payments included. The bank’s login is given in Stripe’s window, on the bank’s page; the site never sees it.',
    'bankFeed.link': 'Link a bank account',
    'bankFeed.linked': 'Linked. Its payments arrive within a few minutes.',
    'bankFeed.linking': 'Opening Stripe…',
    'bankFeed.loadFailed': 'The bank feed could not be read.',
    'bankFeed.menu': 'Bank feed',
    'bankFeed.mayNotLink':
      'Linking an account is for whoever says where the organization’s money goes.',
    'bankFeed.none':
      'No account is linked: payments arrive only when a bank export is read.',
    'bankFeed.noneNotice':
      'The bank feed reads no account. Link the organization’s account from the list menu, Bank feed; until then, read the bank’s export.',
    'bankFeed.notRead':
      '{{account}} is no longer read: the bank’s consent lapsed or the link was cut. Link it again from the list menu, Bank feed.',
    'bankFeed.read': 'Read it now',
    'bankFeed.readQueued':
      'A read is on its way; the list fills within a minute.',
    'bankFeed.reading': 'Asking…',
    'bankFeed.statusActive': 'Read',
    'bankFeed.statusDisconnected': 'Disconnected',
    'bankFeed.statusInactive': 'Not read',
    'incomingPayments.allocationAttached': 'Attached',
    'incomingPayments.allocationCreated': 'Created',
    'incomingPayments.allocationSettled': 'Settled',
    'incomingPayments.allocationsDescription':
      'What a person confirmed this payment was for.',
    'incomingPayments.amountDescription':
      'In the smallest unit of the currency.',
    'incomingPayments.collectionDescription':
      'Payments read from a bank export or a processor’s report, each allocated by a person to the donation, the registration or the order it was for; and refunds the processor made that a person must look at, each set aside once it is dealt with.',
    'incomingPayments.feeDescription': 'What the source kept, where it says.',
    'incomingPayments.identityDescription':
      'The payer in one spelling, as the source knows them; what a confirmed pairing is remembered by.',
    'incomingPayments.ignoredReasonDescription':
      'Why nothing is allocated: a transfer between the organization’s own accounts, a grant with no donor to name; for a refund, what was done about it.',
    'incomingPayments.kindDescription':
      'A payment that came in, or a refund that went back out through the processor.',
    'incomingPayments.kindPayment': 'Payment in',
    'incomingPayments.kindRefund': 'Refund out',
    'incomingPayments.memoDescription':
      'What the payer wrote, where the source carries it.',
    'incomingPayments.plural': 'Incoming payments',
    'incomingPayments.rawDescription': 'The row as the source gave it.',
    'incomingPayments.referenceDescription':
      'The payment’s reference, where the source gives one.',
    'incomingPayments.reversesDescription':
      'The records the refunded payment paid for, and what of it each holds.',
    'incomingPayments.singular': 'Incoming payment',
    'incomingPayments.sourceKeyDescription':
      'What makes this the same payment when the source is read again.',
    'incomingPayments.statusAllocated': 'Allocated',
    'incomingPayments.statusIgnored': 'Ignored',
    'incomingPayments.statusSuggested': 'Suggested',
    'incomingPayments.statusUnmatched': 'Unmatched',
    'incomingPayments.ruleDescription':
      'Allocated with no person: the rule that did it. The member reported this payment’s number and nothing else claimed it.',
    'incomingPayments.ruleReportedReference': 'The member’s reported number',
    'inbox.allocate': 'Confirm the allocation',
    'inbox.allocated': 'Allocated.',
    'inbox.allocating': 'Confirming…',
    'inbox.allocateHeading': 'What this payment was for',
    'inbox.amount': 'Amount',
    'inbox.backToPayer': 'Back to the payer as the inbox read them',
    'inbox.candidateAttach': 'Already entered',
    'inbox.candidateReference': 'The member reported this number',
    'inbox.candidateReported': 'A member reported a payment like this',
    'inbox.chooseMember': 'Choose the member',
    'inbox.chooseOtherMember': 'Choose another member',
    'inbox.chosenMember': 'Offered for {{member}}, whom you chose.',
    'inbox.exportFile': 'The export, as the bank gives it (CSV)',
    'inbox.exportIntro':
      'Each payment is recorded once, however often an export is read; the statement’s other rows are counted and passed over.',
    'inbox.failed': 'That did not go through.',
    'inbox.ignoredBecause': 'Set aside: {{reason}}',
    'inbox.nothingOffered':
      'Nothing is offered for this payment. Choose the member it came from, or set it aside.',
    'inbox.owing': '{{amount}} owing',
    'inbox.partsAddUp': '{{allocated}} of {{total}} allocated',
    'inbox.restIsGift': 'the member asked that the rest be a gift',
    'inbox.payerByEmail': 'The payer’s email is {{member}}’s.',
    'inbox.payerByPairing': 'The payer is remembered as {{member}}.',
    'inbox.payerIntermediary':
      'The payer pays on behalf of others: choose the member this payment is for.',
    'inbox.payerUnknown': 'The inbox does not know who the payer is.',
    'inbox.profile': 'Bank',
    'inbox.read': 'Read the export',
    'inbox.readExport': 'Read a bank export',
    'inbox.readFailed': 'The export could not be read.',
    'inbox.readResult':
      '{{created}} new, {{duplicates}} already in the inbox, {{unrecognized}} other rows passed over, {{unreadable}} rows not read.',
    'inbox.readApplied':
      '{{applied}} matched the number a member reported and were allocated.',
    'inbox.reading': 'Reading…',
    'inbox.refundAside':
      'A refund is not allocated: set it aside, saying what was done about it.',
    'inbox.remember':
      'Remember this payer as {{member}}, so their next payment is matched by itself',
    'inbox.reopen': 'Take it up again',
    'inbox.reopened': 'Taken up again.',
    'inbox.setAside': 'Set aside',
    'inbox.setAsideDone': 'Set aside.',
    'inbox.setAsideHeading': 'Not for anything here',
    'inbox.setAsideReason':
      'Why: a transfer between the organization’s own accounts, a grant with no donor to name',
    'inbox.use': 'Use',
    'instructions.bankDetailsDescription':
      'A routing and account number on a public page is what check and debit fraud starts from. Publish them only if the organization has decided to.',
    'instructions.bankDetailsOnRequest': 'Given on request',
    'instructions.bankDetailsPublished': 'Published',
    'instructions.changedByDescription':
      'Who last changed where money is sent. Set by the site.',
    'instructions.contactDescription':
      'Whom to ask for the details: an email address or a phone.',
    'instructions.globalDescription':
      'Where people send money that does not go through the card processor. A method with no row is not offered.',
    'instructions.handleDescription':
      'The email address or phone number Zelle payments go to.',
    'instructions.linkDescription': 'Where a person pays, or reads more.',
    'instructions.mailToDescription':
      'Where a check is mailed, one line of the address per line. Left empty, that legal entity’s mailing address.',
    'instructions.linkHttps': 'A link starts with https://',
    'instructions.nameRequired': 'Say what this way to pay is called.',
    'instructions.oneRowEach':
      'Each method has one row; only “Other” may repeat.',
    'instructions.paypalNeedsLink': 'A PayPal row needs its link.',
    'instructions.nameDescription':
      'What this way to pay is called, as a person reads it.',
    'instructions.noteDescription':
      'One short remark of your own, per language ("No fee reaches us this way", "Allow five days"). Everything else the site words itself, in every language.',
    'instructions.offeredForDescription':
      'What this way to pay is offered for. Left empty, everything: a PayPal donate button is for donations, not for a stay.',
    'instructions.payeeDescription':
      'Whom a check is made out to. Left empty, the legal name of the main location’s legal entity.',
    'instructions.purposeBookings': 'Registrations and stays',
    'instructions.purposeDonations': 'Donations',
    'instructions.purposeOrders': 'Store orders',
    'instructions.qrDescription':
      'A code to scan, as the bank’s or PayPal’s app gives it.',
    'instructions.recipientNameDescription':
      'The name the payer’s bank will show for that address, so they know they have the right one.',
    'instructions.way': 'Way to pay',
    'instructions.ways': 'Ways to pay',
    'instructions.whereDescription':
      'Where cash is taken, as a sentence ("At the office, Tuesday to Sunday"). Left empty, "Pay in cash when you come."',
    'paymentReports.amountDescription':
      'What the member says they sent, in the smallest unit of the currency.',
    'paymentReports.checkDescription':
      'The check as its writer describes it: the bank’s routing number, the last four digits of the account, the number and the date on it. Never the whole account number.',
    'paymentReports.checkAccountLast4': 'Account, last four digits',
    'paymentReports.checkBank': 'Bank',
    'paymentReports.checkNumber': 'Check number',
    'paymentReports.checkRouting': 'Routing number',
    'paymentReports.checkWrittenOn': 'Date on the check',
    'paymentReports.close': 'Close it',
    'paymentReports.closeHeading': 'Not received',
    'paymentReports.closeReason':
      'Why: nothing arrived, the number belongs to another payment',
    'paymentReports.closed': 'Closed.',
    'paymentReports.closedReasonDescription': 'Why a person closed it.',
    'paymentReports.collectionDescription':
      'Payments members say they sent by Zelle or by check. A report is a claim, never money: it is settled when the bank’s row with its number is allocated, or when a person records the check as received, and closed when nothing comes.',
    'paymentReports.detailsDescription':
      'What the module kept for when the money is recorded: where a gift is for.',
    'paymentReports.docDescription': 'The record it is for; none for a gift.',
    'paymentReports.entryDescription':
      'The payment entry or the donation it became.',
    'paymentReports.failed': 'That did not go through.',
    'paymentReports.incomingPaymentDescription':
      'The bank’s row it was matched to, where it was.',
    'paymentReports.labelDescription':
      'What it is for, as the module words it.',
    'paymentReports.methodCheck': 'Check',
    'paymentReports.notFoundAtDescription':
      'When the bank feed had shown nothing with this number in the business days the app allows after it was reported (three unless it says otherwise). The record owes again and the member was asked to check the number; a row that turns up later still settles it.',
    'paymentReports.payerNameDescription':
      'The name on the account the Zelle came from, as the member gave it.',
    'paymentReports.plural': 'Reported payments',
    'paymentReports.receive': 'Record it as received',
    'paymentReports.receiveAmount': 'Amount received',
    'paymentReports.receiveHeading': 'Received',
    'paymentReports.receiveIntro':
      'Records the payment on what it is for, entered by you, as though you had typed it there. The bank’s row attaches to it when the export is read.',
    'paymentReports.received': 'Recorded.',
    'paymentReports.referenceDescription':
      'The Zelle transaction number, or the check’s number, as the member typed it.',
    'paymentReports.reportedAtDescription':
      'When the member made this report or last corrected it: the business days before it is flagged count from here.',
    'paymentReports.restIsGiftDescription':
      'The member asked that anything sent over what the record owes be taken as a gift. Splitting it to a gift is still yours to confirm in the inbox.',
    'paymentReports.resolvedAtDescription':
      'When it was settled, withdrawn or closed.',
    'paymentReports.resolvedByDescription':
      'Who settled or closed it; none when a rule did.',
    'paymentReports.resolvedRuleDescription':
      'The rule that settled it, where no person did.',
    'paymentReports.singular': 'Reported payment',
    'paymentReports.statusClosed': 'Closed',
    'paymentReports.statusOpen': 'Open',
    'paymentReports.statusSettled': 'Settled',
    'paymentReports.statusWithdrawn': 'Withdrawn',
    'paymentReports.targetDescription': 'The module’s name for what it is for.',
    'paymentReports.working': 'Saving…',
    'payerPairings.collectionDescription':
      'Payers the inbox knows: the member a payer was confirmed to be, or that a payer is an intermediary whose payments a person always allocates.',
    'payerPairings.identityDescription':
      'The payer in one spelling, as the source knows them, e.g. “zelle:jane q public”.',
    'payerPairings.intermediaryDescription':
      'A fund sponsor, a giving platform, a matching program: its payments are never matched to a member by themselves.',
    'payerPairings.intermediaryUnpaired':
      'An intermediary pays for many people and is paired with none.',
    'payerPairings.memberOrIntermediary':
      'Name the member, or mark the payer an intermediary.',
    'payerPairings.labelDescription': 'The payer as the source wrote them.',
    'payerPairings.plural': 'Payer pairings',
    'payerPairings.singular': 'Payer pairing',
    wholeAmount:
      'The amount must be a whole number in the smallest unit of the currency, such as cents.',
    wholeCharge:
      'Stripe charges {{currency}} only in whole units, so the amount must be a multiple of {{step}} in its smallest unit.',
    stripeCustomerDescription:
      'Stripe’s Customer id for this account, created when a module first needs one. Not card data; never edited by hand.',
    'entries.amountDescription': 'In the smallest unit of the currency.',
    'entries.checkNeedsNumber': 'A check needs its number.',
    'entries.description':
      'One row per payment, whoever recorded it. The amount paid is their sum.',
    'methods.bank-transfer': 'Bank transfer (ACH, wire)',
    'methods.card': 'Card',
    'methods.cash': 'Cash',
    'methods.check': 'Check',
    'methods.other': 'Other',
    'methods.paypal': 'PayPal',
    'methods.zelle': 'Zelle',
    'entries.payment': 'Payment',
    'entries.payments': 'Payments',
    'entries.processorMethodDescription':
      'How the processor names the instrument (link, us_bank_account); the processor’s own record is found by the reference.',
    'entries.receivedAtDescription':
      'When the money was received; now, if left empty.',
    'entries.referenceDescription':
      'A check’s number (required), a confirmation the payer can show, the processor’s id.',
    'entries.sources.inbox': 'Allocated from the inbox',
    'entries.sources.processor': 'Recorded by the processor',
    'entries.sources.staff': 'Entered by staff',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}

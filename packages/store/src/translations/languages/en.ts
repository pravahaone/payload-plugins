import type { PluginLanguage } from '../types'

/**
 * The plugin's admin panel strings in English, under the `store` namespace:
 * the labels, descriptions and select options of its collections and of the
 * fields it adds to the ecommerce plugin's collections, accounts and
 * locations. A language the app enables without a file of its own takes
 * these, and the app's own value for a key wins.
 */
export const enTranslations = {
  store: {
    // The ecommerce plugin's own group, one string in every language, so the
    // store's collections sit beside its products and orders.
    group: 'Ecommerce',
    'weightUnits.g': 'grams',
    'weightUnits.oz': 'ounces',
    'weight.description':
      'In {{unit}}. Shipping is priced by the weight of the cart, so a pamphlet and a set of volumes pay differently.',
    'weight.overridesDescription':
      "In {{unit}}. Overrides the product's weight for this variant; leave empty to use the product's.",
    'products.categoriesDescription':
      'The nested taxonomy this product belongs to.',
    'products.collectionsDescription':
      'Flat merchandising groupings for landing pages (e.g. "Gift Ideas") - distinct from the nested categories above.',
    'products.isBundle': 'This product is a bundle',
    'products.isBundleDescription':
      'Enable to assemble this product from other products (e.g. "Field Guides - Full Set" from its 10 volumes, or "New Year Bundle" from unrelated items). Component products stay independently listed and purchasable; buying the bundle does not change their stock.',
    'products.bundleItem': 'Bundle item',
    'products.bundleItems': 'Bundle items',
    'products.bundleItemsDescription':
      'The products included in this bundle, and how many of each.',
    'variants.detailDescription':
      'Optional detail specific to this variant (e.g. "Large, with a gift box") - not shown if left blank.',
    'images.onePrimary': 'Only one image can be marked primary',
    'images.image': 'Image',
    'images.images': 'Images',
    'images.description':
      'Mark at most one image as primary - the storefront uses the first image if none is marked.',
    'images.primary': 'Primary',
    'sku.label': 'SKU',
    'sku.description':
      'Your own code for this item, unique in the store. A spreadsheet import matches rows on it, so an import updates this item instead of adding another.',
    'compareAtPrice.label': 'Compare-at price',
    'compareAtPrice.description':
      'A higher price shown struck through beside the price, for a sale. Shown only, never charged. In the smallest unit of the currency; leave empty for none.',
    'identifiers.identifier': 'Identifier',
    'identifiers.identifiers': 'Identifiers',
    'identifiers.description':
      'External identifiers for this item (ISBN, UPC, ASIN, etc). Add as many as apply.',
    'identifiers.labelDescription': 'Shown only when Type is "Other".',
    'identifiers.types.isbn': 'ISBN',
    'identifiers.types.upc': 'UPC',
    'identifiers.types.ean': 'EAN',
    'identifiers.types.asin': 'ASIN',
    'identifiers.types.gtin': 'GTIN',
    'identifiers.types.mpn': 'MPN',
    'identifiers.types.other': 'Other',
    'scanCode.valueDescription':
      'What a barcode/QR scanner reads for this item - typically one of the identifiers above, or an internal code. Leave blank if this item is not meant to be scanned.',
    'scanCode.formats.qr': 'QR code',
    'scanCode.formats.code128': 'Barcode (Code 128)',
    'scanCode.formats.ean13': 'Barcode (EAN-13)',
    'scanCode.formats.upcA': 'Barcode (UPC-A)',
    'stock.locationStock': 'Location stock',
    'stock.stockByLocation': 'Stock by location',
    'stock.description':
      'Stock on hand at each pickup-enabled location. A location left out of this list is not tracked here at all - treat that as unavailable for pickup there, not as zero stock.',
    'stock.trackStock': 'Track stock',
    'stock.trackStockDescription':
      'When ticked, a checkout is refused for more than the locations below hold, and a placed order lowers their counts. A cancelled or lapsed order gives its items back. When not ticked, the counts are a record only.',
    'stock.orderDescription':
      'What this order took from stock when it was placed, by location. It is given back once if the order is cancelled or lapses.',
    'stock.returnedAtDescription':
      'When the stock was given back. Empty while the order holds it.',
    'productCollections.descriptionDescription':
      "Short blurb for this collection's landing page - not the product's own description.",
    'productCollections.heroImageDescription':
      "Optional banner image for this collection's landing page.",
    'coupons.codeDescription':
      'What the customer types; letters are stored upper-case.',
    'coupons.activeDescription':
      'Untick to stop the code without deleting its history.',
    'coupons.kinds.percent': 'Percentage off',
    'coupons.kinds.fixed': 'Fixed amount off',
    'coupons.valueDescription':
      'A percentage, or an amount in the smallest unit of the currency.',
    'coupons.maxRedemptionsDescription':
      'How many orders may use this code: 1 for once, a number, or empty for no limit.',
    'coupons.redemptionsDescription': 'Counted when an order is confirmed.',
    'coupons.validFromDescription':
      'From the start of this day on the site’s clock. Empty: valid at once.',
    'coupons.validUntilDescription':
      'Through the end of this day on the site’s clock. Empty: never expires.',
    'coupons.customerDescription':
      "A standing discount for one account: applies itself at that account's checkout and cannot be entered by anyone else. Leave empty for a code anyone may enter.",
    'products.taxClassDescription':
      "Empty for the standard rate. A tax class the site's tax rates name, such as reduced or zero, taxes this product at that class's rate, or at the standard rate where the destination has none. The tax rates are set in the site's configuration.",
    'fulfillment.methods.ship': 'Ship to address',
    'fulfillment.methods.pickup': 'Pick up in person',
    'fulfillment.methodDescription':
      'How this order reaches the customer, chosen at checkout: shipped to the address on the order, or collected at a location.',
    'fulfillment.pickupLocationDescription':
      'Where the customer will collect this order. Only locations with `offersPickup` enabled are selectable.',
    'fulfillment.contactPhoneDescription':
      'How to reach the customer about this order. Required for a shipment; optional for a pickup.',
    'fulfillment.noteDescription':
      'What the buyer wrote to the store at checkout, as they wrote it.',
    'fulfillment.groupDescription':
      'Recorded by staff as the order moves: ready for pickup, shipped or collected. Each step mails the customer, and shipped or collected charges the hold.',
    'fulfillment.statuses.pending': 'Pending',
    'fulfillment.statuses.ready': 'Ready for pickup',
    'fulfillment.statuses.shipped': 'Shipped',
    'fulfillment.statuses.collected': 'Collected',
    'fulfillment.trackingReferenceDescription':
      "The carrier's reference, if there is one; it goes in the mail.",
    'fulfillment.statusAtDescription':
      'Stamped when the order is shipped or collected.',
    'orders.changedSinceOpened':
      'This order changed since you opened it. Reload and try again.',
    'orders.paymentStillOpen':
      'This order’s payment is still held or due. Take the payment, or cancel the order, before you mark it completed.',
    'orders.notPaid':
      'This order is not paid, so it cannot be marked completed. It can be once the customer pays again; otherwise cancel it.',
    'orders.refundFirst':
      'An order is marked refunded when its payment is refunded, and this one’s is not. Refund it from the Refund panel, which marks the order, or cancel the order while it is pending.',
    'orders.refundBeforeCancel':
      'Money was taken for this order, and cancelling it here would keep the money. Give it back first: a card payment from the Refund panel, where a whole refund marks the order refunded, and money taken at the counter by taking the payment back on the order’s ledger.',
    'orders.statusEnded':
      'This order was cancelled or refunded, and that cannot be undone: set going again, it would be handed over unpaid. Place a new order instead.',
    'orders.noMoneyBehind':
      'No payment is held or taken for this order, so it cannot be marked shipped or collected.',
    'orders.customerEmailDescription':
      'Where the order’s mail goes, unless it is linked to an account, whose own address is used.',
    'orders.customerNameDescription':
      'The buyer’s name, as the order’s mail greets them.',
    'orders.deviceTimezoneDescription':
      "The zone of the browser the order was placed from, which its mail's times are read on where the buyer's account names none.",
    'orders.preferredLocaleDescription':
      'The language the order was placed in, which its mail is in where the buyer’s account says none.',
    'orders.termsAcceptedAtDescription':
      'When the buyer accepted the terms of use. Set automatically.',
    'orders.termsAcceptedVersionDescription':
      'The version of the terms of use the buyer accepted with this order. Empty where no terms were published. Set automatically.',
    'orders.termsAcceptedVersionIdDescription':
      'The id of the published version of the terms text that was accepted. Set automatically.',
    'orders.shippingAddress': 'Shipping address',
    'lines.description':
      'What was charged, line by line, as priced at confirmation.',
    'lines.couponDescription': 'The coupon a coupon line redeemed.',
    'lines.taxRateDescription': 'Percent.',
    'lines.weightDescription': '{{unit}}, as shipped.',
    'payment.statuses.due': 'Due: to be paid when collected',
    'payment.statuses.authorized': 'Authorized: held, not yet charged',
    'payment.statuses.paid': 'Paid',
    'payment.statuses.failed': 'Failed: the hold declined at capture',
    'payment.statuses.released': 'Released: the hold was cancelled',
    'payment.statuses.refunded': 'Refunded',
    'payment.statuses.partiallyRefunded': 'Partially refunded',
    'payment.refundedAmountDescription':
      'What has been refunded of the payment so far, in the smallest unit of the currency.',
    'refund.heading': 'Refund',
    'refund.left': '{{amount}} of the {{total}} paid can still be refunded.',
    'refund.amount': 'Amount to refund',
    'refund.start': 'Refund',
    'refund.confirm': 'Refund {{amount}} now',
    'refund.working': 'Refunding…',
    'refund.done': '{{amount}} refunded.',
    'refund.failed': 'The refund could not be made. Try again.',
    'payment.description':
      'The hold on the card and how the order was paid, as the customer sees it. The transaction holds the rest. Capture happens when the order is marked shipped or collected, or by the job on the sixth day.',
    'payment.methodDescription':
      'From the payment plugin’s one list of payment methods: a card (or a wallet over one), a bank debit, PayPal, cash, a check, Zelle, or other. The method is the instrument, never the processor.',
    'payment.processorMethodDescription':
      'How Stripe names the instrument (card, link, us_bank_account, cashapp), for an order Stripe took.',
    'payment.captureByDescription':
      'When the job charges the hold if nobody has.',
    'payment.payAgainByDescription':
      'After a decline: the order lapses if not paid by then.',
    'payment.entriesDescription':
      'Payments taken outside the card processor, for an order paid when it is collected: one row per payment. Once they cover the total the order is paid and can be marked collected.',
    'payment.reportDescription':
      'The payment the customer says they sent ahead by Zelle or check, while it waits for the bank. It is not money: the order is paid once the bank’s row is allocated or the payment is recorded as received.',
    'pickup.label': 'Pay when collected',
    'pickup.description':
      'Paid when the order is collected: the payments are on the order.',
    'transactions.checkoutSessionID': 'Stripe Checkout Session ID',
    'carts.wholeQuantity':
      'The quantity must be a whole number of at least one.',
    'users.cartDescription':
      "This user's open cart, via the plugin's own `customer` relationship; a cart once ordered is not listed. Read-only - carts are managed through the storefront, never edited here.",
    'locations.offersPickupDescription':
      'Customers can choose to pick up store orders from this location instead of having them shipped. Enables it as a choice in per-product stock tracking and at checkout.',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}

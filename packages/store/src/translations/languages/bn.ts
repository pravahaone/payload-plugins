import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The store module's panel strings in Bengali, key for key with `en.ts`. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  store: {
    group: 'Ecommerce',
    'weightUnits.g': 'গ্রাম',
    'weightUnits.oz': 'আউন্স',
    'weight.description':
      '{{unit}}-এ। শিপিংয়ের দাম কার্টের ওজন অনুযায়ী, তাই একটি পুস্তিকা আর কয়েক খণ্ডের সেটের খরচ আলাদা।',
    'weight.overridesDescription':
      '{{unit}}-এ। এই ভেরিয়েন্টের জন্য পণ্যের ওজনের বদলে প্রযোজ্য; পণ্যেরটি ব্যবহার করতে ফাঁকা রাখুন।',
    'products.categoriesDescription': 'এই পণ্য যে স্তরবিন্যস্ত বিভাগগুলোর অন্তর্ভুক্ত।',
    'products.collectionsDescription':
      'ল্যান্ডিং পাতার জন্য সমতল পণ্য-সংগ্রহ (যেমন “উপহারের ভাবনা”) - ওপরের স্তরবিন্যস্ত বিভাগ থেকে আলাদা।',
    'products.isBundle': 'এই পণ্যটি একটি বান্ডল',
    'products.isBundleDescription':
      'অন্য পণ্য দিয়ে এই পণ্যটি গড়তে চালু করুন (যেমন 10টি খণ্ড থেকে “ফিল্ড গাইড - সম্পূর্ণ সেট”, বা সম্পর্কহীন জিনিস থেকে “নববর্ষ বান্ডল”)। অংশ-পণ্যগুলো আলাদাভাবে তালিকাভুক্ত ও কেনার যোগ্য থাকে; বান্ডল কিনলে তাদের স্টক বদলায় না।',
    'products.bundleItem': 'বান্ডলের জিনিস',
    'products.bundleItems': 'বান্ডলের জিনিসগুলি',
    'products.bundleItemsDescription':
      'এই বান্ডলে অন্তর্ভুক্ত পণ্য, এবং প্রতিটি কতগুলো।',
    'variants.detailDescription':
      'এই ভেরিয়েন্টের নিজস্ব ঐচ্ছিক বিবরণ (যেমন “বড়, উপহারের বাক্সসহ”) - ফাঁকা রাখলে দেখানো হয় না।',
    'images.onePrimary': 'কেবল একটি ছবিকে প্রাথমিক হিসেবে চিহ্নিত করা যায়',
    'images.image': 'ছবি',
    'images.images': 'ছবিগুলি',
    'images.description':
      'সর্বোচ্চ একটি ছবিকে প্রাথমিক হিসেবে চিহ্নিত করুন - কোনোটি চিহ্নিত না থাকলে বিপণি প্রথম ছবিটি ব্যবহার করে।',
    'images.primary': 'প্রাথমিক',
    'identifiers.identifier': 'শনাক্তকারী',
    'identifiers.identifiers': 'শনাক্তকারীগুলি',
    'identifiers.description':
      'এই জিনিসের বাহ্যিক শনাক্তকারী (ISBN, UPC, ASIN, ইত্যাদি)। যতগুলো প্রযোজ্য যোগ করুন।',
    'identifiers.labelDescription': 'ধরন “অন্যান্য” হলেই শুধু দেখানো হয়।',
    'identifiers.types.isbn': 'ISBN',
    'identifiers.types.upc': 'UPC',
    'identifiers.types.ean': 'EAN',
    'identifiers.types.asin': 'ASIN',
    'identifiers.types.gtin': 'GTIN',
    'identifiers.types.mpn': 'MPN',
    'identifiers.types.other': 'অন্যান্য',
    'scanCode.valueDescription':
      'বারকোড/QR স্ক্যানার এই জিনিসের জন্য যা পড়ে - সাধারণত ওপরের কোনো একটি শনাক্তকারী, বা একটি অভ্যন্তরীণ কোড। এই জিনিস স্ক্যান করার জন্য না হলে ফাঁকা রাখুন।',
    'scanCode.formats.qr': 'QR কোড',
    'scanCode.formats.code128': 'বারকোড (Code 128)',
    'scanCode.formats.ean13': 'বারকোড (EAN-13)',
    'scanCode.formats.upcA': 'বারকোড (UPC-A)',
    'stock.locationStock': 'কেন্দ্রের স্টক',
    'stock.stockByLocation': 'কেন্দ্র অনুযায়ী স্টক',
    'stock.description':
      'সংগ্রহের সুবিধা থাকা প্রতিটি কেন্দ্রে হাতে থাকা স্টক। এই তালিকায় না থাকা কেন্দ্রের হিসাব এখানে রাখা হয় না - তাকে সেখানে সংগ্রহের জন্য অনুপলব্ধ ধরুন, শূন্য স্টক নয়।',
    'productCollections.descriptionDescription':
      'এই সংগ্রহের ল্যান্ডিং পাতার জন্য সংক্ষিপ্ত পরিচিতি - পণ্যের নিজের বিবরণ নয়।',
    'productCollections.heroImageDescription':
      'এই সংগ্রহের ল্যান্ডিং পাতার জন্য ঐচ্ছিক ব্যানার ছবি।',
    'coupons.codeDescription':
      'গ্রাহক যা টাইপ করেন; অক্ষরগুলো বড় হাতের করে সংরক্ষিত হয়।',
    'coupons.activeDescription': 'ইতিহাস না মুছে কোডটি বন্ধ করতে টিক তুলে দিন।',
    'coupons.kinds.percent': 'শতাংশ ছাড়',
    'coupons.kinds.fixed': 'নির্দিষ্ট পরিমাণ ছাড়',
    'coupons.valueDescription': 'একটি শতাংশ, অথবা মুদ্রার ক্ষুদ্রতম এককে একটি পরিমাণ।',
    'coupons.maxRedemptionsDescription':
      'কতগুলো অর্ডার এই কোড ব্যবহার করতে পারে: একবারের জন্য 1, একটি সংখ্যা, বা কোনো সীমা না থাকলে ফাঁকা।',
    'coupons.redemptionsDescription': 'অর্ডার নিশ্চিত হলে গোনা হয়।',
    'coupons.validFromDescription': 'ফাঁকা: সঙ্গে সঙ্গে বৈধ।',
    'coupons.validUntilDescription': 'ফাঁকা: কখনও মেয়াদ শেষ হয় না।',
    'coupons.customerDescription':
      'একটি অ্যাকাউন্টের জন্য স্থায়ী ছাড়: সেই অ্যাকাউন্টের চেকআউটে নিজে থেকে প্রযোজ্য হয় এবং অন্য কেউ এটি লিখতে পারেন না। যেকোনো কেউ লিখতে পারেন এমন কোডের জন্য ফাঁকা রাখুন।',
    'storeSettings.tier': 'পরিমাণভিত্তিক ছাড়ের ধাপ',
    'storeSettings.tiers': 'পরিমাণভিত্তিক ছাড়ের ধাপগুলি',
    'storeSettings.tiersDescription':
      'অর্ডারের আকার অনুযায়ী পুরো বিপণির ছাড়: কার্টের উপমোট যে সর্বোচ্চ ধাপে পৌঁছায়, তা পুরো অর্ডারে একবার প্রযোজ্য হয়। পরিমাণ মুদ্রার ক্ষুদ্রতম এককে।',
    'storeSettings.thresholdDescription': 'যে উপমোট থেকে এই ধাপ প্রযোজ্য।',
    'storeSettings.rate': 'শিপিং হার',
    'storeSettings.rates': 'শিপিং হারগুলি',
    'storeSettings.ratesDescription':
      'প্রতিটি গন্তব্য-গোষ্ঠীর জন্য একটি হার। যে হারে কোনো দেশের নাম নেই, তা বাকি সব জায়গার জন্য। কার্টের ওজন স্তর বেছে নেয়; শেষ স্তরের চেয়ে ভারী কার্ট সেখানে পাঠানো যায় না।',
    'storeSettings.rateLabelDescription':
      'শিপিং লাইন হিসেবে গ্রাহককে দেখানো হয়, যেমন “সাধারণ ডাক”।',
    'storeSettings.countriesDescription':
      'এই হার যে দেশগুলোর জন্য। বাকি সব দেশের হারের জন্য ফাঁকা রাখুন।',
    'storeSettings.freeAboveDescription':
      'ছাড়ের পর উপমোট এই পরিমাণে পৌঁছালে বিনামূল্যে পাঠানো হয়। বিনামূল্যে শিপিং না দিতে ফাঁকা রাখুন।',
    'storeSettings.band': 'ওজন-স্তর',
    'storeSettings.bands': 'ওজন-স্তরগুলি',
    'storeSettings.bandsDescription':
      'প্রতিটি স্তর হলো {{unit}}-এ ওজনের একটি ঊর্ধ্বসীমা এবং একটি নির্দিষ্ট পরিমাণ।',
    'storeSettings.bandUpToDescription': 'সর্বোচ্চ এত {{unit}} পর্যন্ত।',
    'storeSettings.taxRate': 'করের হার',
    'storeSettings.taxRates': 'করের হারগুলি',
    'storeSettings.taxRatesDescription':
      'অর্ডারের গন্তব্য অনুযায়ী হার: সংগ্রহের কেন্দ্রের দেশ ও অঞ্চল, অথবা শিপিং ঠিকানার। মেলে না এমন গন্তব্যে কর 0%।',
    'storeSettings.regionDescription':
      'রাজ্য বা প্রদেশ, দেশটিতে দরকার হলে; পুরো দেশের জন্য ফাঁকা রাখুন।',
    'fulfillment.methods.ship': 'ঠিকানায় পাঠান',
    'fulfillment.methods.pickup': 'নিজে এসে সংগ্রহ করুন',
    'fulfillment.methodDescription':
      'চেকআউটে বেছে নেওয়া, এই অর্ডার কীভাবে গ্রাহকের কাছে পৌঁছায়: অর্ডারের ঠিকানায় পাঠানো, অথবা কোনো কেন্দ্র থেকে সংগ্রহ।',
    'fulfillment.pickupLocationDescription':
      'গ্রাহক এই অর্ডারটি কোথা থেকে সংগ্রহ করবেন। শুধু `offersPickup` চালু থাকা কেন্দ্রগুলো বেছে নেওয়া যায়।',
    'fulfillment.contactPhoneDescription':
      'এই অর্ডার নিয়ে গ্রাহকের সঙ্গে কীভাবে যোগাযোগ করা যায়। পাঠানোর ক্ষেত্রে আবশ্যক; সংগ্রহের ক্ষেত্রে ঐচ্ছিক।',
    'fulfillment.groupDescription':
      'অর্ডার হস্তান্তর বা ডাকে পাঠানো হলে কর্মীরা নথিভুক্ত করেন। পাঠানো হয়েছে বলে চিহ্নিত করলে গ্রাহককে ইমেল পাঠানো হয়।',
    'fulfillment.statuses.pending': 'অপেক্ষমাণ',
    'fulfillment.statuses.shipped': 'পাঠানো হয়েছে',
    'fulfillment.statuses.collected': 'সংগ্রহ করা হয়েছে',
    'fulfillment.trackingReferenceDescription':
      'বাহকের রেফারেন্স, যদি থাকে; এটি ইমেলে যায়।',
    'fulfillment.statusAtDescription': 'অবস্থা অপেক্ষমাণ থেকে বদলালে চিহ্নিত হয়।',
    'orders.customerEmailDescription':
      'যেখানে অর্ডারের মেইল যায়, যদি না এটি কোনো অ্যাকাউন্টের সঙ্গে যুক্ত থাকে; তখন অ্যাকাউন্টের নিজের ঠিকানা ব্যবহার হয়।',
    'orders.customerNameDescription':
      'ক্রেতার নাম, যে নামে অর্ডারের মেইল তাঁকে সম্বোধন করে।',
    'orders.deviceTimezoneDescription':
      'যে ব্রাউজার থেকে অর্ডার দেওয়া হয়েছে তার সময় অঞ্চল, যাতে মেইলের সময় পড়া হয় যখন ক্রেতার অ্যাকাউন্ট কোনো সময় অঞ্চল বলে না।',
    'orders.preferredLocaleDescription':
      'যে ভাষায় অর্ডার দেওয়া হয়েছে, যে ভাষায় মেইল পাঠানো হয় যখন ক্রেতার অ্যাকাউন্ট কোনো ভাষা বলে না।',
    'orders.shippingAddress': 'শিপিং ঠিকানা',
    'lines.description': 'যা নেওয়া হয়েছে, লাইন ধরে, নিশ্চিতকরণের সময়ের দামে।',
    'lines.couponDescription': 'কুপন লাইনে যে কুপন ব্যবহার হয়েছে।',
    'lines.taxRateDescription': 'শতাংশ।',
    'lines.weightDescription': '{{unit}}, যেমন পাঠানো হয়েছে।',
    'payment.statuses.due': 'বাকি — সংগ্রহের সময় দিতে হবে',
    'payment.statuses.authorized': 'অনুমোদিত — আটকে রাখা, এখনও নেওয়া হয়নি',
    'payment.statuses.paid': 'পরিশোধিত',
    'payment.statuses.failed': 'ব্যর্থ — নেওয়ার সময় আটকে রাখা অর্থ প্রত্যাখ্যাত হয়েছে',
    'payment.statuses.released': 'ছেড়ে দেওয়া — আটকে রাখা বাতিল হয়েছে',
    'payment.statuses.refunded': 'অর্থ ফেরত',
    'payment.description':
      'কার্ডে আটকে রাখা অর্থ এবং অর্ডারটি কীভাবে পরিশোধ হয়েছে, গ্রাহক যেভাবে দেখেন। বাকিটা লেনদেনে থাকে। অর্ডার পাঠানো বা সংগ্রহ করা হয়েছে বলে চিহ্নিত হলে, অথবা ষষ্ঠ দিনে নির্ধারিত কাজের মাধ্যমে, অর্থ নেওয়া হয়।',
    'payment.methodDescription':
      'প্ল্যাটফর্মের একমাত্র পেমেন্ট পদ্ধতির তালিকা থেকে: কার্ড (বা কার্ডের ওপর চলা ওয়ালেট), ব্যাংক ডেবিট, PayPal, নগদ, চেক, Zelle, বা অন্যান্য। পদ্ধতি মানে অর্থ দেওয়ার মাধ্যম, প্রসেসর কখনও নয়।',
    'payment.processorMethodDescription':
      'Stripe যে অর্ডার নিয়েছে, তার মাধ্যমকে Stripe যে নামে ডাকে (card, link, us_bank_account, cashapp)।',
    'payment.captureByDescription':
      'কেউ না নিলে নির্ধারিত কাজটি কখন আটকে রাখা অর্থ নেয়।',
    'payment.payAgainByDescription':
      'প্রত্যাখ্যানের পর: এর মধ্যে পরিশোধ না হলে অর্ডারটি বাতিল হয়ে যায়।',
    'payment.entriesDescription':
      'সংগ্রহের সময় পরিশোধ করা অর্ডারের জন্য, কার্ড প্রসেসরের বাইরে নেওয়া পেমেন্ট: প্রতিটি পেমেন্টের জন্য একটি সারি। এগুলো মোট পরিমাণ পূরণ করলে অর্ডারটি পরিশোধিত হয় এবং সংগ্রহ করা হয়েছে বলে চিহ্নিত করা যায়।',
    'payment.reportDescription':
      'গ্রাহক Zelle বা চেকে আগেই পাঠিয়েছেন বলে জানানো পেমেন্ট, ব্যাংকের অপেক্ষায় থাকাকালীন। এটি অর্থ নয়: ব্যাংকের সারি বরাদ্দ হলে বা পেমেন্ট পাওয়া গেছে বলে নথিভুক্ত হলে অর্ডারটি পরিশোধিত হয়।',
    'pickup.label': 'সংগ্রহের সময় পরিশোধ করুন',
    'pickup.description': 'অর্ডার সংগ্রহের সময় পরিশোধ: পেমেন্টগুলো অর্ডারে আছে।',
    'users.cartDescription':
      'এই ব্যবহারকারীর ই-কমার্স কার্ট, প্লাগইনের নিজস্ব `customer` সম্পর্কের মাধ্যমে। শুধু পড়ার জন্য - কার্ট বিপণি থেকে পরিচালিত হয়, এখানে কখনও সম্পাদনা করা হয় না।',
    'locations.offersPickupDescription':
      'গ্রাহকেরা বিপণির অর্ডার পাঠানোর বদলে এই কেন্দ্র থেকে সংগ্রহ করা বেছে নিতে পারেন। পণ্য অনুযায়ী স্টকের হিসাবে ও চেকআউটে এটিকে একটি বিকল্প হিসেবে চালু করে।',
  },
}

/** Bengali for Bangladesh (`bn-BD`), from the one table. */
export const bnBd: PluginLanguage = {
  dateFNSKey: 'bn-BD',
  translations: bnTranslations,
}

/** Bengali for India (`bn-IN`), from the one table. */
export const bnIn: PluginLanguage = {
  dateFNSKey: 'bn-IN',
  translations: bnTranslations,
}

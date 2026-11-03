import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The donation module's panel strings in Bengali, key for key with `en.ts`. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  donation: {
    group: 'দান',
    donor: 'দাতা',
    'currencies.cad': 'CAD',
    'currencies.eur': 'EUR',
    'currencies.gbp': 'GBP',
    'currencies.usd': 'USD',
    'donations.amountDescription':
      'মুদ্রার ক্ষুদ্রতম এককে: EUR-এর ক্ষেত্রে সেন্ট, তাই €25.00 হলো 2500। এটি প্রসেসরের নিজস্ব রীতি, তাই কার্ডে দেওয়া দানের সারি তার পরিমাণ হুবহু তুলে নেয় এবং কোনো মোট ইউরোতে যোগ করা হয় না।',
    'donations.collectionDescription':
      'প্রতিটি দানের জন্য একটি সারি, কখনও একত্র করা মোট নয়। কার্ডে দেওয়া দান প্রসেসর থেকে আসে; অন্য সব দান — চেক, নগদ, ট্রান্সফার — কর্মীরা এখানে একটি একটি করে লেখেন।',
    'donations.coveredFeeDescription':
      'পরিমাণের মধ্যে প্রসেসরের ফি মেটাতে দাতা যা যোগ করেছেন, একই এককে। এটি দানের ও তার রসিদের অংশ; শুধু হিসাবের প্রতিবেদনের জন্য আলাদা রাখা হয়।',
    'donations.currencyDescription':
      'ISO 4217, ছোট হাতের অক্ষরে, প্রসেসর যেভাবে লেখে।',
    'donations.donatedAtDescription':
      'যে তারিখে দান করা হয়েছে, যে তারিখে লেখা হয়েছে তা নয়। বার্ষিক চিঠি এই তারিখ ধরেই হিসাব করে।',
    'donations.donorDescription':
      'যে অ্যাকাউন্টের সঙ্গে দানটি যুক্ত, যদি দাতার একটি থাকে। অতিথি অ্যাকাউন্ট ছাড়াই দান করেন; দুই ক্ষেত্রেই ইমেল ও নামই নথি।',
    'donations.emailDescription':
      'যেখানে দাতার রসিদ পাঠানো হয়। অ্যাকাউন্ট বেছে নিলে এবং এটি ফাঁকা রাখলে অ্যাকাউন্ট থেকে নেওয়া হয়।',
    'donations.enteredByDescription':
      'সাইন ইন করা কর্মী থেকে নির্ধারিত হয়। প্রসেসর যে দান নথিভুক্ত করেছে তার ক্ষেত্রে ফাঁকা।',
    'donations.externalReferenceDescription':
      'হাতের কাছে যা আছে: প্রসেসরের পেমেন্ট আইডি, চেক নম্বর, ট্রান্সফারের নিশ্চিতকরণ।',
    'donations.methodDescription':
      'প্ল্যাটফর্মের একমাত্র পেমেন্ট পদ্ধতির তালিকা থেকে, যাতে ব্যাংক এক্সপোর্ট থেকে পড়া দান হাতে লেখা দানের সঙ্গে মেলে। পদ্ধতি মানে অর্থ দেওয়ার মাধ্যম, প্রসেসর কখনও নয়: প্রসেসর যে দান নিয়েছে তা যা দিয়ে পরিশোধ হয়েছে সেভাবেই নথিভুক্ত হয় — কার্ড বা কার্ডের ওপর চলা ওয়ালেট, ব্যাংক ডেবিট, PayPal, বা অন্যান্য — এবং তার রেফারেন্স হলো প্রসেসরের আইডি। অন্য সব দান এখানে কেউ নিজে নথিভুক্ত করেন।',
    'donations.processorMethodDescription':
      'প্রসেসর যে দান নিয়েছে, তার মাধ্যমকে প্রসেসর যে নামে ডাকে (link, us_bank_account, cashapp); প্রসেসরের নিজস্ব রেকর্ড রেফারেন্স দিয়ে খুঁজে পাওয়া যায়।',
    'donations.processorReferenceDescription':
      'এই দান যে পেমেন্টের রেকর্ড, তার প্রসেসর-প্রদত্ত আইডি, প্রসেসর পেমেন্ট নিলে বসানো হয়। প্রতি পেমেন্টে একটিই দান, তাই প্রসেসরের দুবার পাঠানো বার্তা কিছুই দুবার নথিভুক্ত করে না।',
    'donations.givenWithDescription':
      'অন্য কোনো পেমেন্টের সঙ্গে এলে, দানটি কীসের পাশাপাশি দেওয়া হয়েছে: একটি নিবন্ধন বা একটি থাকা, যার মূল্য এর অংশ নয়।',
    'donations.givenWithValueDescription':
      'সেটির আনুমানিক মূল্য, যে মডিউলের সঙ্গে এসেছে সেটি যেভাবে মূল্য ধরে (থাকার ধরনের এক রাতের মূল্য), মুদ্রার ক্ষুদ্রতম এককে। রসিদে তা উল্লেখ থাকে।',
    'donations.noteDescription': 'শুধু কর্মীদের জন্য; দাতাকে কখনও দেখানো হয় না।',
    'donations.nameDescription':
      'দাতার নাম, যে নামে রসিদ তাঁকে সম্বোধন করে। অ্যাকাউন্ট বেছে নিলে এবং এটি ফাঁকা রাখলে অ্যাকাউন্ট থেকে নেওয়া হয়।',
    'donations.preferredLocaleDescription':
      'যে ভাষায় দাতা দান করেছেন, যে ভাষায় তাঁকে মেল পাঠানো হয় যখন তাঁর অ্যাকাউন্ট কোনো ভাষা বলে না।',
    'donations.publicIdDescription':
      'সিস্টেমের বাইরে দানটি যে রেফারেন্সে পরিচিত, সারিটি তৈরি হওয়ার পর নির্ণীত হয়। একা এটি অনন্য নয়, এবং কখনও সম্পাদনা করা হয় না।',
    'donations.receiptSentDescription':
      'এই দানের জন্য রসিদের ইমেল পাঠানো হয়েছে কি না। প্রসেসর যে দান নথিভুক্ত করেছে তার ক্ষেত্রে চিহ্নিত থাকে; হাতে লেখা দান কর্মীরা রসিদ না পাঠানো পর্যন্ত না-পাঠানো থাকে, তাই বহু বছরের ইতিহাস লিখলেও কেউ রসিদ পান না।',
    'donations.refundedAmountDescription':
      'পরিমাণের মধ্যে দাতাকে যা ফেরত গেছে, একই এককে। পুরো পেমেন্ট ফেরত দেওয়া হলে, অথবা শুধু এই দানের জন্য করা পেমেন্টের কোনো অংশ ফেরত দেওয়া হলে, প্রসেসর এটি বসায়; অন্য ক্ষেত্রে, যেমন আংশিক ফেরত আসা চেক, এখানে লিখুন। রসিদ ও বার্ষিক চিঠি পরিমাণ থেকে এটি বাদ দিয়ে হিসাব করে।',
    'donations.statusCompleted': 'সম্পন্ন',
    'donations.statusDescription':
      'হাতে লেখা দান স্বভাবতই সম্পন্ন; ফেরত, বিরোধ বা ব্যর্থতার কথা প্রসেসর জানায়। বিরোধাধীন দান হলো যা দাতার ব্যাংক ফিরিয়ে নিয়েছে: তার কোনো রসিদ নেই এবং তা কোনো চিঠিতে থাকে না।',
    'donations.statusDisputed': 'বিরোধাধীন',
    'donations.statusFailed': 'ব্যর্থ',
    'donations.statusRefunded': 'ফেরত দেওয়া হয়েছে',
    'donations.timeZoneDescription':
      'দানটি কোথায় দেওয়া হয়েছে, টাইমজোন হিসেবে (Europe/Madrid): রসিদ ও বার্ষিক চিঠি সেখানকার দিন ধরে তারিখ দেয়। অনলাইনে দিলে দাতার নিজের টাইমজোন; সরাসরি নেওয়া বা এখানে লেখা দানের ক্ষেত্রে, ফাঁকা রাখলে, কেন্দ্রের টাইমজোন।',
    'giving.linkHttps': 'লিংক https:// দিয়ে শুরু হয়।',
    'giving.platformNeedsLink': 'দান প্ল্যাটফর্মের জন্য তার লিংক দরকার।',
    'giving.contactDescription': 'কাকে জিজ্ঞাসা করতে হবে: একটি ইমেল ঠিকানা বা ফোন।',
    'giving.introductionDescription':
      'দান পাতার ওপরে সংস্থার নিজের কয়েকটি কথা, প্রতিটি ভাষায়। পাতাটির একমাত্র মুক্ত লেখা: বাকি সবকিছু সাইট নিজেই লেখে।',
    'giving.kindBequest': 'উইলে দান',
    'giving.kindEmployerMatching': 'নিয়োগকর্তার সমপরিমাণ দান',
    'giving.kindGivingPlatform': 'একটি দান প্ল্যাটফর্ম (PayPal Giving Fund)',
    'giving.kindSecurities': 'শেয়ার ও সিকিউরিটি',
    'giving.linkLocationDescription': 'যে কেন্দ্রের দান এই লিঙ্কে যায়।',
    'giving.nameDescription':
      'প্ল্যাটফর্মের নাম: সমপরিমাণ দানের জন্য সংস্থাটি যেখানে তালিকাভুক্ত (Benevity), অথবা দান প্ল্যাটফর্মটি (ফাঁকা রাখলে PayPal Giving Fund)।',
    'giving.noteDescription': 'আপনার নিজের একটি ছোট মন্তব্য, প্রতিটি ভাষায়।',
    'giving.paypalByLocationDescription':
      'যে কেন্দ্রের নিজস্ব PayPal বোতাম আছে, সেই কেন্দ্রের জন্য দান সেখানে পাঠানো হয়; অন্য সব দান ওপরের PayPal সারিতে।',
    'giving.paypalLink': 'PayPal লিঙ্ক',
    'giving.processingFee': 'দাতা যে প্রসেসিং ফি বহন করতে পারেন',
    'giving.processingFeeDescription':
      'কার্ড বা ব্যাংক অ্যাকাউন্ট থেকে দান করা দাতাকে দান পাতা একটি টিক-না-দেওয়া বাক্স দেখায়, যাতে তিনি প্রসেসরের ফি যোগ করে পুরো দান আমাদের কাছে পৌঁছে দিতে পারেন। যা যোগ করেন তা তাঁর দানের ও রসিদের অংশ। প্রসেসরের ড্যাশবোর্ডে যেমন দেখায় তেমনভাবে আপনার কার্ডের হার লিখুন: অলাভজনক হার মঞ্জুর হলে সেটি।',
    'giving.processingFeeFixed': 'প্রতি চার্জে নির্দিষ্ট পরিমাণ',
    'giving.processingFeeFixedDescription':
      'মুদ্রার ক্ষুদ্রতম এককে: £0.30-এর জন্য 30।',
    'giving.processingFeeOffered': 'দাতাদের ফি বহন করার সুযোগ দিন',
    'giving.processingFeePercent': 'প্রতি চার্জের শতাংশ',
    'giving.processingFeePercentDescription': '2.9%-এর জন্য 2.9।',
    'giving.processingFeeRecurringPercent': 'মাসিক দানে অতিরিক্ত শতাংশ',
    'giving.processingFeeRecurringPercentDescription':
      'নিয়মিত চার্জে প্রসেসর যা বাড়তি নেয়: Stripe Billing-এর 0.7%।',
    'giving.paypalLinks': 'কেন্দ্র অনুযায়ী PayPal লিঙ্ক',
    'giving.way': 'দানের উপায়',
    'giving.ways': 'দান করার অন্যান্য উপায়',
    'giving.waysDescription':
      'দান করার যেসব উপায় পেমেন্টের উপায় নয়। দান পাতায়, দানের জন্য দেওয়া ওপরের পেমেন্টের উপায়গুলোর পরে দেখানো হয়।',
    'location.description':
      'এই দান যে কেন্দ্রের জন্য: এর আয় সেই কেন্দ্রের, এবং এর রসিদে সেই কেন্দ্রের আইনি সত্তা ছাপা হয়। ফাঁকা রাখলে, প্রধান কেন্দ্র।',
    'receipt.byDonorAdvisedFund': 'একটি দাতা-পরামর্শিত তহবিল',
    'receipt.byGivingPlatform': 'একটি দান প্ল্যাটফর্ম (PayPal Giving Fund)',
    'receipt.byOrganization': 'সংস্থা নিজে',
    'receipt.entityDescription':
      'আমাদের কোন আইনি সত্তা এই দানের রসিদ দেয়। ফাঁকা রাখলে, দানের কেন্দ্রের আইনি সত্তা। হিসাবের খাতায় যা আছে তা-ই লিখুন: এক সত্তার নামে লেখা কিন্তু অন্য কেন্দ্রের কাজের জন্য দেওয়া চেকের রসিদ খাতা অনুযায়ী যেকোনোটি দিতে পারে।',
    'receipt.nameDescription':
      'প্ল্যাটফর্ম বা তহবিলের নাম, দাতা যে নামে চেনেন। দাতা এটি দানের পাশে দেখেন।',
    'receipt.receiptedByDescription':
      'দাতাকে কর রসিদ কে দেয়। দান প্ল্যাটফর্ম বা দাতা-পরামর্শিত তহবিলের মাধ্যমে আসা দানের রসিদ তারাই দেয়: দাতাকে এখানে ধন্যবাদ জানানো হয়, তিনি আমাদের কাছ থেকে কোনো রসিদ পান না, এবং এটি আমাদের বার্ষিক চিঠির কোনো লাইন নয়।',
    'recurringDonations.amountDescription':
      'প্রতি চার্জে, মুদ্রার ক্ষুদ্রতম এককে, দানের পরিমাণের মতোই।',
    'recurringDonations.collectionDescription':
      'নিয়মিত দান সম্পর্কে প্রসেসর যা জানে: এর অবস্থা ও আইডিগুলো, শুধু প্রসেসরই লেখে। প্রতিটি চার্জ দানের একটি সারি।',
    'recurringDonations.coveredFeeDescription':
      'প্রতি চার্জের পরিমাণের মধ্যে প্রসেসরের ফি মেটাতে দাতা যা যোগ করেছেন।',
    'recurringDonations.donorDescription':
      'যে অ্যাকাউন্ট নিয়মিত দান করছে, যদি দাতার একটি থাকে।',
    'recurringDonations.intervalMonthly': 'মাসিক',
    'recurringDonations.intervalYearly': 'বার্ষিক',
    'recurringDonations.processorDescription':
      'কোন প্রসেসর সাবস্ক্রিপশনটি রাখে। এটি একটি ক্ষেত্র, যাতে দ্বিতীয় কোনো প্রসেসর শুধু একটি বাড়তি বিকল্প হয়।',
    'recurringDonations.processorStripe': 'Stripe',
    'recurringDonations.statusActive': 'সক্রিয়',
    'recurringDonations.statusCanceled': 'বাতিল',
    'recurringDonations.statusDescription': 'প্রসেসর যেমন জানায়, তার নিজের ভাষায়।',
    'recurringDonations.statusIncomplete': 'অসম্পূর্ণ',
    'recurringDonations.statusIncompleteExpired': 'অসম্পূর্ণ (মেয়াদোত্তীর্ণ)',
    'recurringDonations.statusPastDue': 'পেমেন্ট বকেয়া',
    'recurringDonations.statusPaused': 'স্থগিত',
    'recurringDonations.statusTrialing': 'পরীক্ষামূলক',
    'recurringDonations.statusUnpaid': 'অপরিশোধিত',
    'recurringDonations.processorReferenceDescription':
      'প্রসেসরের নিজস্ব সাবস্ক্রিপশন আইডি।',
    'recurringDonations.timeZoneDescription':
      'দাতা যে টাইমজোন থেকে দান করেছেন; প্রতিটি চার্জের রসিদের তারিখ সেই অনুযায়ী।',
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

import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The subscription module's panel strings in Bengali, key for key with `en.ts`. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  subscription: {
    group: 'নিউজলেটার',
    'issues.collectionDescription':
      'কী পাঠানো হয়েছে, কাকে, কখন। কোনো ডকুমেন্ট প্রথম প্রকাশিত হলে, কর্মীরা আবার পাঠালে, বা সংকলন থেকে তৈরি হয়; কখনও হাতে নয়।',
    'issues.contentDescription':
      'প্রতিটি ভাষায় বার্তা, যেমন পাঠানো হয়েছে। কাজ শুরু হওয়ার সময় নেওয়া হয়; পরে উৎসে সম্পাদনা এখানে কিছুই বদলায় না।',
    'issues.createdByDescription': 'কে এটি প্রকাশ করেছেন বা পাঠিয়েছেন।',
    'issues.failedCountDescription': 'যে প্রাপকদের প্রদানকারী সরাসরি প্রত্যাখ্যান করেছে।',
    'issues.itemsDescription': 'একটি সংকলন যে ডকুমেন্টগুলো জড়ো করেছে।',
    'issues.kindDigest': 'সংকলন',
    'issues.kindPublish': 'প্রথম প্রকাশ',
    'issues.kindResend': 'আবার পাঠানো',
    'issues.lastErrorDescription':
      'শেষ চেষ্টা কেন থেমেছে। সফলভাবে আবার শুরু হওয়ার পরেও রাখা হয়।',
    'issues.lastRecipientIdDescription':
      'শেষ চেষ্টা করা প্রাপকের আইডি। এটি মুছলে সংখ্যাটি শুরু থেকে আবার চলে এবং সবাইকে আবার মেইল যায়।',
    'issues.reasonDescription': 'কর্মী যেমন বলেছেন, এটি কেন আবার পাঠানো হয়েছে।',
    'issues.recipientCountDescription':
      'পাঠানো শুরু হওয়ার সময় গোনা: সংখ্যাটি তৈরির সময় যাঁরা সাবস্ক্রাইব করেছিলেন, যাঁদের মেল পাঠানো যায় না তাঁদের বাদে।',
    'issues.sendAtDescription':
      'কাজ কখন শুরু হতে পারে। ততক্ষণ সংখ্যাটি ডকুমেন্ট থেকে বাতিল করা যায়।',
    'issues.sentAtDescription': 'পাঠানো কখন শেষ হয়েছে।',
    'issues.sentCountDescription': 'এখন পর্যন্ত যত প্রাপকের কাছে পাঠানোর চেষ্টা হয়েছে।',
    'issues.sourceDescription': 'এই সংখ্যাটি যে ডকুমেন্টের প্রতিলিপি।',
    'issues.statusDescription':
      'পাঠানোর কাজটি নির্ধারণ করে। কোনো সংখ্যা `sending`-এ আটকে থাকা মানে কাজটি থেমে গেছে; পরের বার কার্সর থেকে আবার শুরু হয়।',
    'issues.statusFailed': 'ব্যর্থ',
    'issues.statusScheduled': 'নির্ধারিত',
    'issues.statusSending': 'পাঠানো হচ্ছে',
    'issues.statusSent': 'পাঠানো হয়েছে',
    'issues.tagsDescription':
      'কাদের সাবস্ক্রাইবাররা এটি পেয়েছেন: এগুলোর যেকোনোটিতে নিশ্চিত সাবস্ক্রিপশন থাকা মানুষ, বাদ-তালিকার কাউকে বাদ দিয়ে।',
    'issues.titleDescription': 'সংখ্যাটি তৈরির সময়, সাইটের ডিফল্ট ভাষায় বিষয়।',
    'status.cancel': 'বাতিল করুন',
    'status.cancelled': 'বাতিল হয়েছে। কিছুই পাঠানো হবে না।',
    'status.counting': 'পাঠানো হচ্ছে: প্রাপকদের গোনা হচ্ছে…',
    'status.couldNotCancel': 'বাতিল করা যায়নি।',
    'status.couldNotLookUp': 'প্রাপকদের খুঁজে দেখা যায়নি।',
    'status.couldNotResume': 'আবার শুরু করা যায়নি।',
    'status.couldNotSendAgain': 'আবার পাঠানো যায়নি।',
    'status.failedAfter': '{{recipients}} জনের মধ্যে {{sent}} জনের পরে ব্যর্থ',
    'status.heading': 'নিউজলেটার',
    'status.keepAsIs': 'যেমন আছে রাখুন',
    'status.loading': 'লোড হচ্ছে…',
    'status.mailsAt': '{{when}}-এ মেইল যাবে{{again}}।',
    'status.mailsNever': 'এটি প্রকাশ করলে কাউকে মেল পাঠানো হয় না।',
    'status.mailsOnce':
      'প্রথম প্রকাশের সময়, এর ট্যাগগুলোর সাবস্ক্রাইবারদের কাছে একবার মেইল যায়।',
    'status.nobodySubscribed': 'এই মুহূর্তে এর ট্যাগগুলোতে কেউ সাবস্ক্রাইব করেননি।',
    'status.nothingSent': 'কিছুই পাঠানো হয়নি।',
    'status.reasonPlaceholder': 'কেন আবার পাঠানো হচ্ছে (নথিভুক্ত হবে)',
    'status.resume': 'আবার শুরু করুন',
    'status.resumed': 'আবার শুরু হয়েছে। যাদের কাছে এখনও পৌঁছায়নি, তাদের কাছে পাঠানো চলবে।',
    'status.scheduled': 'নির্ধারিত। আগে বাতিল না হলে {{when}}-এ মেইল যাবে।',
    'status.sendAgain': 'আবার পাঠান',
    'status.sendAgainAsk': 'আবার পাঠান…',
    'status.sendAgainTo':
      '{{count}} জন সাবস্ক্রাইবারকে আবার পাঠাবেন? বাতিলের সময়সীমার পরে মেইল যাবে।',
    'status.sendAgainToUpTo':
      'সর্বোচ্চ {{count}} জন সাবস্ক্রাইবারকে আবার পাঠাবেন? বাতিলের সময়সীমার পরে মেইল যাবে।',
    'status.sendAgainToOne':
      '1 জন সাবস্ক্রাইবারকে আবার পাঠাবেন? বাতিলের সময়সীমার পরে মেইল যাবে।',
    'status.sending': 'পাঠানো হচ্ছে: {{recipients}} জনের মধ্যে {{sent}} জন',
    'status.sent': '{{when}} {{recipients}} জনের মধ্যে {{sent}} জনকে পাঠানো হয়েছে',
    'status.sentAgain': ' (আবার পাঠানো)',
    'status.sentAgainReason': ' — আবার পাঠানো: {{reason}}',
    'sources.firstPublishedAtDescription':
      'এটি প্রথম কখন প্রকাশিত হয়েছে। পাঠানো একবারই হয়, তখন।',
    'sources.sendOnPublish': 'প্রথম প্রকাশে সাবস্ক্রাইবারদের মেইল পাঠান',
    'sources.sendOnPublishDescription':
      'প্রথম প্রকাশের সময়, এই ডকুমেন্টের ট্যাগগুলোর সাবস্ক্রাইবারদের কাছে একবার পাঠানো হয়। পরের সম্পাদনা পাতা বদলায়, কোনো ইনবক্সের কিছু নয়।',
    'sources.visibilityBoth': 'সাইটে ও ইমেলে',
    'sources.visibilityDescription':
      'শুধু ইমেলে বেছে নিলে এটি একটি ঘোষণা হয়: প্রকাশের সময় মেইল যায় এবং সাইটে এর কোনো পাতা থাকে না।',
    'sources.visibilityEmail': 'শুধু ইমেলে',
    'sources.visibilityWeb': 'শুধু সাইটে',
    'suppressions.collectionDescription':
      'মেইল-না-পাঠানোর তালিকা। পরিকল্পিতভাবে অ্যাকাউন্ট মুছে ফেলার পরেও থাকে। এখানে কোনো সারি মুছলে আবার পাঠানো চালু হয়।',
    'suppressions.emailDescription':
      'লেখার কোড ছোট হাতের অক্ষরে রূপান্তর করে, যাতে বড়-ছোট হাতের অক্ষরের তফাতে একটি ঠিকানা দুবার বাদ-তালিকায় না ওঠে এবং খোঁজার সময় বাদ-তালিকার কোনো ঠিকানা চোখ এড়িয়ে না যায়।',
    'suppressions.noteDescription':
      'কর্মীদের জন্য ঐচ্ছিক প্রসঙ্গ। তথ্যভিত্তিক রাখুন: এটি ব্যক্তিগত তথ্য এবং তথ্য-প্রাপ্তির অনুরোধে প্রকাশযোগ্য।',
    'suppressions.reasonBounced': 'স্থায়ী বাউন্স',
    'suppressions.reasonComplained': 'স্প্যাম অভিযোগ',
    'suppressions.reasonDescription':
      'আচরণ ঠিক করে: শুধু `unsubscribed` ব্যক্তি আবার সম্মতি দিলে বাতিল হতে পারে। বাকিগুলো পাঠানো সরাসরি আটকায়।',
    'suppressions.reasonErased': 'অনুরোধে মুছে ফেলা',
    'suppressions.reasonManual': 'কর্মীদের যোগ করা',
    'suppressions.reasonUnsubscribed': 'আনসাবস্ক্রাইব করেছেন',
    'tags.description':
      'সাইন-আপ ফর্মে চেকবক্সের পাশে দেখানো হয়। কেউ কী পেতে রাজি হচ্ছেন এবং মোটামুটি কত ঘন ঘন, তা বলুন। যন্ত্রে অনুবাদ করা হয় না: একজন মানুষ এতেই সম্মতি দেন।',
    'tags.frequencyDaily': 'দৈনিক সংকলন',
    'tags.frequencyDescription':
      'সংকলন শেষ সংখ্যার পর থেকে ট্যাগটির অধীনে যা প্রকাশিত হয়েছে তা একটি বার্তায় জড়ো করে।',
    'tags.frequencyImmediate': 'সঙ্গে সঙ্গে, প্রতিটি ডকুমেন্ট প্রকাশিত হলেই',
    'tags.frequencyWeekly': 'সাপ্তাহিক সংকলন',
    'tags.groupDescription':
      'মানুষ ট্যাগে সাবস্ক্রাইব করেন। সাবস্ক্রাইবযোগ্য ট্যাগের অধীনের ডকুমেন্ট প্রথম প্রকাশে তার সাবস্ক্রাইবারদের মেইল পাঠায়।',
    'tags.subscribableDescription':
      'সাইন-আপ ফর্মে ও নিউজলেটার পছন্দের পাতায় দেওয়া হয়। মেইলিং বন্ধ করতে টিক তুলে দিন: বিদ্যমান সম্মতির রেকর্ড অক্ষুণ্ণ থাকে এবং আর কিছু পাঠানো হয় না।',
    'subscribers.accountDescription':
      'যে অ্যাকাউন্টের সদস্য অ্যাকাউন্ট পাতা থেকে এই সারি সামলান। ঐচ্ছিক: বেশিরভাগ সাবস্ক্রাইবারের কোনো অ্যাকাউন্ট নেই। যুক্ত বা একই ঠিকানার স্মরণীয় বা সীমাবদ্ধ অ্যাকাউন্ট এর মেইল বন্ধ করে।',
    'subscribers.collectionDescription':
      'কাকে মেইল পাঠানো হয়, প্রতি ঠিকানায় একটি সারি। সাবস্ক্রাইব করলে এখানে একটি সারি তৈরি হয়, কখনো অ্যাকাউন্ট নয়; সদস্য অ্যাকাউন্ট পাতা থেকে নিজের মেইলিং সামলালে সারিটি অ্যাকাউন্টের সঙ্গে যুক্ত হয়।',
    'subscribers.emailDescription':
      'মেইলিং কোথায় যায়। ছোট হাতের অক্ষরে রাখা হয়, তাই এক ঠিকানার একটিই সারি।',
    'subscribers.preferredLocaleDescription':
      'মেইলিংয়ের ভাষা: যে ভাষায় ব্যক্তি সাবস্ক্রাইব বা নিশ্চিত করেছেন। খালি থাকলে যুক্ত অ্যাকাউন্টের ভাষা।',
    'subscribers.sourceDescription':
      'অনুরোধ কোথা থেকে এসেছে: ফুটারের ফর্ম, অ্যাকাউন্ট পাতা, কর্মীদের আমদানি। সম্মতির রেকর্ডের অংশ।',
    'subscribers.statusDescription':
      'শুধু `subscribed`-কে মেইল পাঠানো যায়। `pending` নিশ্চিত করেননি এবং নিশ্চিতকরণের অনুরোধ ছাড়া কিছুই পান না।',
    'subscribers.statusPending': 'নিশ্চিতকরণের অপেক্ষায়',
    'subscribers.statusSubscribed': 'সাবস্ক্রাইব করেছেন',
    'subscribers.statusUnsubscribed': 'আনসাবস্ক্রাইব করেছেন',
    'subscribers.subscription': 'সাবস্ক্রিপশন',
    'subscribers.subscriptions': 'সাবস্ক্রিপশনগুলি',
    'subscribers.subscriptionsDescription':
      'এই ব্যক্তি যেসব মেইলিং চেয়েছেন। সম্মতি প্রতিটি ট্যাগের জন্য আলাদা এবং তার নিজস্ব সময়চিহ্ন থাকে।',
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

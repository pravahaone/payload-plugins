import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The content module's panel strings in Bengali, key for key with `en.ts`. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  content: {
    address: 'ঠিকানা',
    addressDescription: 'এটি কোথায় অবস্থিত, যতটা জানা আছে: রাস্তা, শহর, বা দুটোই।',
    biographies: 'জীবনী',
    biography: 'জীবনী',
    biographyDescription:
      'সাইট যে মানুষের কথা বলে, তাঁর একটি সংক্ষিপ্ত সর্বজনীন বিবরণ — একজন বক্তা, একজন লেখক, কোনো উদ্ধৃতির উৎস। এটি অ্যাকাউন্ট নয়: এখান থেকে কেউ সাইন ইন করে না, আর এখানকার কিছুই কোনো অ্যাকাউন্ট থেকে আসে না।',
    biographyText: 'জীবনী',
    biographyTextDescription: 'কয়েকটি বাক্য, যেমন কার্ডে বা লেখক-পরিচিতিতে দেখায়।',
    born: 'জন্ম',
    coordinates: 'স্থানাঙ্ক',
    coordinatesDescription:
      'মানচিত্রে পিনের জন্য। দশমিক ডিগ্রিতে; উত্তর ও পূর্ব ধনাত্মক।',
    description: 'বিবরণ',
    descriptionDescription: 'কয়েকটি বাক্য, যেমন কার্ডে দেখায়।',
    'dates.circa': 'আনুমানিক (আনু.)',
    'dates.date': 'তারিখ',
    'dates.end': 'কবে পর্যন্ত',
    'dates.endBeforeStart': 'শেষের তারিখ শুরুর আগে পড়েছে।',
    'dates.endDescription': 'সময়সীমার জন্য: কবে শেষ হয়েছিল, একই নির্ভুলতায় জানা।',
    'dates.precision': 'কতটুকু জানা',
    'dates.precisionDescription':
      'তারিখের কতটুকু জানা। মাস বা বছর তার প্রথম দিন হিসেবে রাখা হয়; কেউ জানে না এমন তারিখ খালি রাখা হয়।',
    'dates.precisions.day': 'দিন',
    'dates.precisions.month': 'মাস',
    'dates.precisions.year': 'বছর',
    died: 'প্রয়াণ',
    earlierName: 'পূর্বনাম',
    earlierNameDescription:
      'আগে যে নামে পরিচিত ছিলেন, যেমন জন্মের সময়ের নাম। ঐচ্ছিক।',
    facilities: 'সুবিধা',
    facility: 'সুবিধা',
    facilityDescription:
      'সংস্থার নিজের জমিতে থাকা কিছু — একটি হল, একটি ভবন, একটি কোর্স, একটি রাইড — যার নাম অন্য ডকুমেন্টে আসে। এটি কেন্দ্র নয়: এর নিজস্ব ঠিকানা নেই, এখানে কিছু বুক করা হয় না, আর এটি ফুটারে থাকে না।',
    hoursDescription: 'কখন খোলা থাকে, যেখানে তা যে কেন্দ্রে এটি আছে তার থেকে আলাদা।',
    coordinatesBoth: 'দুটি স্থানাঙ্কই দিন, অথবা কোনোটিই নয়।',
    kind: 'ধরন',
    kindDescription: 'কোন ধরন, যে আইকন দিয়ে এটি দেখানো হয় তার জন্য।',
    latitude: 'অক্ষাংশ',
    longitude: 'দ্রাঘিমাংশ',
    'languages.bn': 'বাংলা',
    'languages.es': 'স্প্যানিশ',
    'languages.fr': 'ফরাসি',
    'languages.hi': 'হিন্দি',
    'languages.sa': 'সংস্কৃত',
    name: 'নাম',
    nameInScript: 'নিজস্ব লিপিতে নাম',
    nameInScriptDescription:
      'নামটি তার নিজের ভাষা যেভাবে লেখে, সেই ভাষা চিহ্নিত করে দেখানো হয়, যাতে সঠিক ফন্ট ও উচ্চারণ ব্যবহৃত হয়। ঐচ্ছিক।',
    nameLanguage: 'এর ভাষা',
    languageRequired: 'কোন ভাষায় লেখা, তা বলুন।',
    people: 'ব্যক্তি',
    peopleDescription: 'এটি কাদের জীবনের অংশ।',
    picture: 'ছবি',
    place: 'স্থান',
    placeDescription:
      'সাইটে উল্লেখ আছে কিন্তু এখানকার কিছুই যার ওপর নির্ভর করে না এমন কোনো জায়গা — একটি ভবন, একটি ছোট শহর, একটি শহর, অন্য কোথাও একটি ক্যাম্পাস। এটি কেন্দ্র নয়: সেখানে কিছু বুক করা, আয়োজন করা বা সংগ্রহ করা হয় না।',
    places: 'স্থান',
    portrait: 'প্রতিকৃতি',
    role: 'ভূমিকা',
    roleDescription: 'এক লাইনে: ভূমিকা, পদ বা সংশ্লিষ্টতা।',
    summary: 'সারসংক্ষেপ',
    summaryDescription: 'এক-দুটি বাক্য, যেমন সময়রেখায় দেখায়।',
    tenure: 'কার্যকাল',
    tenureDescription:
      'প্রতিকৃতির নিচে কার্ডে যেমন দেখায়, তেমন তারিখ বা সময়সীমা: “1921–1987”, “সভাপতি 1998–2011”।',
    quote: 'উদ্ধৃতি',
    quoteChecked: 'যাচাই',
    quoteCheckedAgainst: 'কীসের সঙ্গে',
    quoteCheckedBy: 'কে',
    quoteCheckedDescription:
      'কে উক্তিটি তার উৎসের সঙ্গে মিলিয়ে দেখেছেন, কোন সংস্করণে, এবং কবে। কীসের সঙ্গে মেলানো হয়েছে তা এখানে বলা থাকলে তবেই উদ্ধৃতি প্রকাশিত হয়।',
    quoteCheckedOn: 'কবে',
    quoteCite: 'অনলাইনে',
    quoteDescription:
      'উৎসের সঙ্গে মিলিয়ে দেখা একটি বাণী, যা পৃষ্ঠা ও পোস্ট উদ্ধৃত করে: সাইটের প্রতিটি ভাষায় উক্তিটি, অন্য ভাষায় প্রথম বলা হলে মূলটি, কে বলেছেন এবং কোথা থেকে।',
    quoteOriginal: 'মূল',
    quoteOriginalDescription:
      'প্রথম যেভাবে বলা বা লেখা হয়েছিল, নিজস্ব লিপিতে, যেখানে তা সাইটের ভাষা নয়। অনুবাদের নিচে, তার ভাষা চিহ্নিত করে দেখানো হয়।',
    quoteOriginalLanguage: 'এর ভাষা',
    quoteReference: 'সূত্র',
    quoteReferenceDescription: 'খণ্ড, অংশ, পৃষ্ঠা বা তারিখ।',
    quoteSpeaker: 'কে বলেছেন',
    quoteText: 'উক্তি',
    quoteTextDescription:
      'পাঠকের ভাষায়: সাইটের প্রতিটি ভাষায় অনুবাদ, অথবা যে ভাষায় বলা হয়েছিল সেখানে মূল উক্তিটিই।',
    quoteTranslator: 'কার অনুবাদ',
    quoteTranslatorDescription: '“আমাদের অনুবাদ”, অথবা প্রকাশিত অনুবাদ, অনুবাদকের নামসহ।',
    quoteTransliteration: 'প্রতিবর্ণীকরণ',
    quoteTransliterationDescription: 'মূলটি লাতিন অক্ষরে, জোরে পড়ার জন্য। ঐচ্ছিক।',
    quoteUnchecked:
      'প্রকাশের আগে উক্তিটি উৎসের সঙ্গে মিলিয়ে দেখুন, এবং কীসের সঙ্গে মিলিয়েছেন তা লিখুন।',
    quoteWork: 'গ্রন্থ',
    quotes: 'উদ্ধৃতি',
    timelineEntries: 'সময়রেখার ঘটনা',
    timelineEntry: 'সময়রেখার ঘটনা',
    timelineEntryDescription:
      'সাইট যে তারিখযুক্ত মুহূর্তের কথা বলে — একটি প্রতিষ্ঠা, একটি উদ্বোধন, একটি বার্ষিকী — কাদের জীবনের অংশ, কোথায়, আর কোন কেন্দ্রে। পৃষ্ঠার সময়রেখা এগুলিরই একটি তালিকা।',
    title: 'শিরোনাম',
    when: 'কবে',
    whenDescription:
      'যতটা জানা: একটি দিন, একটি মাস বা একটি বছর, দরকারে আনুমানিক, আর সময়সীমার জন্য একটি শেষ।',
    linkNone: 'কোথাও না',
    linkPage: 'একটি পৃষ্ঠা',
    linkUrl: 'অন্য কোথাও একটি পৃষ্ঠা',
    whereToSend: 'পাঠককে কোথায় পাঠাবেন',
    whereToSendDescription:
      'যে পৃষ্ঠা পুরো গল্পটি বলে, অন্য কোথাও একটি পৃষ্ঠা, অথবা কোথাও না। এখানে একবারই রাখা হয়, যাতে প্রতিটি উল্লেখ একইভাবে লিঙ্ক করে।',
    'albums.access': 'কে দেখতে পারবেন',
    'albums.accessDescription':
      'সবাই, সাইন ইন করা যে-কেউ, অথবা একটি গোষ্ঠী। প্রতিটি ছবিরও নিজস্ব সেটিং আছে, আর পাঠককে দুটিই পেরোতে হয়।',
    'albums.collectionDescription':
      'ছবির সংকলন; প্রকাশিত হলে প্রতিটি তার সেটিংয়ে বলা মানুষেরা দেখতে পান। এর ছবিগুলি অ্যালবামের ছবিতে যোগ করা হয়, আর প্যানেলের বাইরের কেউ দেখার আগে প্রতিটি পর্যালোচনা করা হয়।',
    'albums.consent.altMissing':
      '{{count}}টি অনুমোদিত ছবিতে এখনও সাইটের ডিফল্ট ভাষায় বিকল্প টেক্সট নেই। প্রকাশের আগে লিখুন।',
    'albums.consent.at': 'কবে',
    'albums.consent.by': 'কে',
    'albums.consent.description':
      'প্রতিবার প্রকাশের সময় জিজ্ঞাসা করা হয়, এবং কে কবে নিশ্চিত করেছেন তার সঙ্গে রাখা হয়।',
    'albums.consent.required': 'অ্যালবাম প্রকাশের আগে এটি নিশ্চিত করুন।',
    'albums.consent.stored': 'শেষ নিশ্চিতকরণ',
    'albums.consent.storedDescription':
      'অ্যালবামটি শেষবার প্রকাশের সময় কে ওপরের বাক্যটি নিশ্চিত করেছেন, কবে, এবং বাক্যটি তখন কেমন ছিল।',
    'albums.consent.storedWording': 'যা নিশ্চিত করা হয়েছে',
    'albums.consent.wording':
      'এই অ্যালবামের ছবিতে যাঁদের চেনা যায়, তাঁরা সবাই দেখানোয় সম্মতি দিয়েছেন, এবং চেনা যায় এমন কোনো শিশুকে বাবা-মা বা অভিভাবকের সম্মতি ছাড়া দেখানো হয়নি।',
    'albums.cover': 'প্রচ্ছদ',
    'albums.coverDescription':
      'অ্যালবামের নিজের ছবিগুলির একটি। সর্বজনীন অ্যালবামের জন্য একটি অনুমোদিত ও সর্বজনীন ছবি দরকার।',
    'albums.coverNotPublic':
      'সর্বজনীন অ্যালবামের প্রচ্ছদ তার নিজের ছবিগুলির একটি, যা অনুমোদিত ও সর্বজনীন।',
    'albums.coverRequired':
      'সর্বজনীন অ্যালবামের একটি প্রচ্ছদ দরকার: একটি অনুমোদিত, সর্বজনীন ছবি।',
    'albums.date': 'তারিখ',
    'albums.dateDescription': 'ছবিগুলি কবে তোলা হয়েছিল, অ্যালবামগুলি সাজানোর জন্য।',
    'albums.description': 'বিবরণ',
    'albums.descriptionDescription': 'অ্যালবাম সম্পর্কে কয়েকটি বাক্য।',
    'albums.group': 'ছবি',
    'albums.photos.access': 'কে দেখতে পারবেন',
    'albums.photos.accessDescription':
      'আপনি অন্য কিছু না বাছলে, সাইন ইন করা যে-কেউ। পাঠককে অ্যালবামের সেটিংও পেরোতে হয়, তাই একটি ছবি তার অ্যালবামের চেয়ে সীমিত হতে পারে, কখনো বেশি খোলা নয়।',
    'albums.photos.album': 'অ্যালবাম',
    'albums.photos.caption': 'ক্যাপশন',
    'albums.photos.captionDescription': 'ছবির সঙ্গে দেখানো হয়।',
    'albums.photos.collectionDescription':
      'অ্যালবামের ছবিগুলি, প্রতিটি একটি ফাইল। অনুমোদিত না হওয়া এবং তার অ্যালবাম প্রকাশিত না হওয়া পর্যন্ত এখানকার কিছুই প্যানেলের বাইরে দেখানো হয় না।',
    'albums.photos.people': 'ছবিতে কে আছেন',
    'albums.photos.peopleBeforeApproval': 'অনুমোদনের আগে বলুন ছবিতে কাকে চেনা যায়।',
    'albums.photos.peopleDescription': 'ছবিতে কাকে চেনা যায়।',
    'albums.photos.peopleOptions.adults': 'শুধু প্রাপ্তবয়স্ক',
    'albums.photos.peopleOptions.minors': 'তাঁদের মধ্যে একটি শিশু আছে',
    'albums.photos.peopleOptions.none': 'কেউ নেই',
    'albums.photos.plural': 'অ্যালবামের ছবি',
    'albums.photos.review': 'পর্যালোচনা',
    'albums.photos.reviewAt': 'পর্যালোচনার সময়',
    'albums.photos.reviewBy': 'পর্যালোচক',
    'albums.photos.reviewNote': 'নোট',
    'albums.photos.reviewStatus': 'স্থিতি',
    'albums.photos.reviewStatuses.approved': 'অনুমোদিত',
    'albums.photos.reviewStatuses.pending': 'পর্যালোচনার অপেক্ষায়',
    'albums.photos.reviewStatuses.withheld': 'আটকে রাখা',
    'albums.photos.singular': 'অ্যালবামের ছবি',
    'albums.photos.tagsDescription':
      'এই ছবিটি কী নিয়ে, যেখানে তা অ্যালবামের থেকে আলাদা।',
    'albums.photos.uploadedBy': 'যোগ করেছেন',
    'albums.photosDescription':
      'অ্যালবামের ছবিগুলি, যে ক্রমে দেখানো হয়। ক্রম বদলাতে টেনে আনুন।',
    'albums.plural': 'অ্যালবাম',
    'albums.singular': 'অ্যালবাম',
    'albums.title': 'শিরোনাম',
    'albums.wallUnknown': '“{{value}}” নামে কোনো গোষ্ঠী দেওয়া হয় না।',
    'albums.access.member': 'সাইন ইন করা যে-কেউ',
    'albums.access.public': 'সবাই',
    'kinds.building': 'ভবন',
    'kinds.campus': 'ক্যাম্পাস',
    'kinds.city': 'শহর',
    'kinds.hall': 'হল',
    'kinds.room': 'কক্ষ',
    'kinds.shop': 'দোকান',
    'kinds.town': 'ছোট শহর',
    postKind: 'ধরন',
    postKindDescription:
      'এটি কী ধরনের লেখা। এটিই ঠিক করে পোস্টটি কোথায় তালিকাভুক্ত হবে এবং কোন ঠিকানায় পাওয়া যাবে।',
    'postKinds.announcement': 'ঘোষণা',
    'postKinds.announcementDescription':
      'সংস্থার খবর, /announcements-এর অধীনে তালিকাভুক্ত।',
    'postKinds.article': 'নিবন্ধ',
    'postKinds.articleDescription': 'একটি লেখা, /articles-এর অধীনে তালিকাভুক্ত।',
    'postKinds.report': 'প্রতিবেদন',
    'postKinds.reportDescription':
      'কোনো অনুষ্ঠানে কী হয়েছিল, /reports-এর অধীনে এবং অনুষ্ঠানের পৃষ্ঠায় তালিকাভুক্ত।',
    postKindUnknown: '“{{kind}}” নামে কোনো ধরন দেওয়া হয় না।',
    postPath: 'ঠিকানা',
    postPathDescription:
      'সাইটে পোস্টের ঠিকানা, এর ধরন ও স্লাগ থেকে। যেকোনোটি বদলালে এটিও বদলায়, আর পুরোনো ঠিকানা নতুনটিতে নিয়ে যায়।',
    'blocks.bannerError': 'ত্রুটি',
    'blocks.bannerInfo': 'তথ্য',
    'blocks.bannerSuccess': 'সাফল্য',
    'blocks.bannerWarning': 'সতর্কতা',
    'blocks.callToAction': 'পদক্ষেপের আহ্বান',
    'blocks.callsToAction': 'পদক্ষেপের আহ্বান',
    'blocks.codeCss': 'CSS',
    'blocks.codeJavascript': 'Javascript',
    'blocks.codeTypescript': 'Typescript',
    'blocks.form': 'ফর্ম ব্লক',
    'blocks.formEnableIntro': 'সূচনার বিষয়বস্তু চালু করুন',
    'blocks.formIntro': 'সূচনার বিষয়বস্তু',
    'blocks.forms': 'ফর্ম ব্লক',
    'blocks.promoCard': 'প্রচার কার্ড',
    'blocks.promoCards': 'প্রচার কার্ড',
    'blocks.promoEyebrowDescription':
      'শিরোনামের ওপরে ছোট লেবেল — “নতুন”, “এই মাসে”। ঐচ্ছিক।',
    'blocks.promoImageDescription':
      'ঐচ্ছিক। চওড়া ছবি সবচেয়ে ভালো দেখায় — কার্ডটি সরু, আর লম্বা ছবি লেখাকে প্যানেলের বাইরে ঠেলে দেয়।',
    'blocks.document': 'ডকুমেন্ট',
    'blocks.documentDate': 'তারিখ',
    'blocks.documentLabel': 'লেবেল',
    'blocks.documentList': 'ডকুমেন্ট',
    'blocks.documentLists': 'ডকুমেন্টের তালিকা',
    'blocks.documents': 'ডকুমেন্ট',
    'blocks.documentsHeading': 'শিরোনাম',
    'blocks.galleries': 'গ্যালারি',
    'blocks.gallery': 'গ্যালারি',
    'blocks.galleryCaption': 'ক্যাপশন',
    'blocks.galleryCaptionDescription': 'ছবির নিচে এক লাইন। ঐচ্ছিক।',
    'blocks.galleryColumns': 'কলাম',
    'blocks.galleryColumnsDescription':
      'পূর্ণ প্রস্থে পাশাপাশি কয়টি; ফোনে সবসময় একটি।',
    'blocks.galleryPicture': 'ছবি',
    'blocks.galleryPictures': 'ছবি',
    'blocks.quote': 'উদ্ধৃতি',
    'blocks.quoteAttribution': 'উৎসের উল্লেখ',
    'blocks.quoteAttributionDescription':
      'এমন উৎসের জন্য যা কোনো ব্যক্তি নয় বা যার কোনো রেকর্ড নেই: একটি প্রতিবেদন, একটি কমিটি। দুটিই দেওয়া থাকলে ব্যক্তির পাশে দেখানো হয়।',
    'blocks.quoteCite': 'যেখান থেকে উদ্ধৃত',
    'blocks.quoteRecord': 'যাচাই করা উদ্ধৃতি',
    'blocks.quoteRecordDescription':
      'রেকর্ড থেকে একটি উদ্ধৃতি, তার মূল ও উৎসসহ। এর বদলে এখানে কোনো বাণী লিখতে চাইলে খালি রাখুন।',
    'blocks.quoteCiteDescription':
      'উক্তিটি যেখান থেকে নেওয়া, অনলাইনে থাকলে তার ঠিকানা।',
    'blocks.quoteSource': 'কে বলেছেন',
    'blocks.quoteSourceDescription':
      'একটি জীবনী; রেকর্ড যেখানে বলে, নামটি সেখানে লিঙ্ক করে।',
    'blocks.quoteText': 'উক্তি',
    'blocks.quotes': 'উদ্ধৃতি',
    'blocks.personFacts': 'একজন ব্যক্তির তথ্য',
    'blocks.personFactsBiography': 'কার',
    'blocks.personFactsBiographyDescription':
      'যে জীবনী থেকে তথ্য পড়া হয়: প্রতিকৃতি, নাম, তারিখ, ভূমিকা ও কার্যকাল।',
    'blocks.personFactsPlural': 'ব্যক্তিদের তথ্য',
    'blocks.video': 'ভিডিও',
    'blocks.videoPoster': 'পোস্টার',
    'blocks.videoPosterDescription':
      'দর্শক ভিডিও চালানো পর্যন্ত যা ভিডিওর জায়গায় থাকে। না থাকলে, একটি সাধারণ কন্ট্রোল।',
    'blocks.videoTitle': 'শিরোনাম',
    'blocks.videoTitleDescription':
      'কন্ট্রোলটি ভিডিওকে কী বলে উল্লেখ করে; স্ক্রিন রিডারে জোরে পড়া হয়।',
    'blocks.videoUnknown': 'শুধু YouTube বা Vimeo-এর ঠিকানাই দেখানো যায়।',
    'blocks.videoUrl': 'ভিডিওর ঠিকানা',
    'blocks.videoUrlDescription':
      'একটি YouTube বা Vimeo ঠিকানা। দর্শক চালানোর আগে প্লেয়ারের কিছুই লোড হয় না, আর তখন প্লেয়ারের ট্র্যাকিং-হীন ঠিকানা থেকে লোড হয়।',
    'blocks.videos': 'ভিডিও',
    'panelPreset.description':
      'প্যানেলটি কীভাবে সাজানো। যেটিই বাছুন, কলাম, সারি, পদক্ষেপের আহ্বান ও উইজেট নিজেদের আকার ধরে রাখে।',
    'panelPreset.groups': 'এই লেআউটে {{count}}টি কলাম থাকে।',
    'panelPreset.items': 'এই লেআউটে একটি কলামে {{count}}টি সারি থাকে।',
    'panelPreset.label': 'লেআউট',
    'panelPreset.noWidget':
      'এই লেআউটে উইজেটের জায়গা নেই; “লিঙ্ক + ফিচার” বাছুন বা উইজেটটি সরান।',
    'panelPreset.unknown': '“{{layout}}” নামে কোনো লেআউট দেওয়া হয় না।',
    'panelPreset.widgetRequired': 'এই লেআউটে কলামের পাশে একটি উইজেট দরকার।',
    'panelPresets.described': 'বিবরণসহ লিঙ্ক',
    'panelPresets.describedDescription':
      'চারটি পর্যন্ত কলাম, প্রতিটি সারিতে একটি আইকন, একটি শিরোনাম ও এক লাইন।',
    'panelPresets.feature': 'লিঙ্ক + ফিচার',
    'panelPresets.featureDescription':
      'চারটি পর্যন্ত কলাম এবং তাদের পাশে ঠিক একটি উইজেট।',
    'panelPresets.links': 'লিঙ্ক',
    'panelPresets.linksDescription': 'লিঙ্কের এক থেকে তিনটি সাধারণ কলাম।',
    'panelPresets.tiles': 'টাইল',
    'panelPresets.tilesDescription':
      'এক সারিতে দুই থেকে চারটি সমৃদ্ধ টাইল, প্রতিটিতে একটি ছবি বা আইকন।',
    'listing.block': 'তালিকা',
    'listing.blocks': 'তালিকা',
    'listing.collection': 'সংগ্রহ',
    'listing.collectionRequired': 'তালিকার জন্য একটি সংগ্রহ বেছে নিন।',
    'listing.filters.albumTags': 'অ্যালবামের ট্যাগ',
    'listing.filters.beneath': 'কোন পৃষ্ঠার নিচে',
    'listing.filters.inside': 'কীসের ভেতরে',
    'listing.filters.tags': 'ট্যাগ',
    'listing.from': 'কবে থেকে',
    'listing.thisMonth': 'এই মাসে, যেকোনো বছরের',
    'listing.thisMonthDescription':
      'যেকোনো বছরের চলতি মাসে যা ঘটেছিল: বার্ষিকী। শুধু বছর জানা তারিখ কখনো আসে না।',
    'listing.thisMonthNotDated':
      'শুধু যে সংগ্রহের তারিখ তাদের নির্ভুলতা ধরে রাখে, তাকেই এই মাসে সীমিত করা যায়।',
    'listing.intro': 'সূচনা',
    'listing.limit': 'কয়টি',
    'listing.limitNotTaken': 'এই রূপটি {{counts}}টি আইটেম সাজায়।',
    'listing.notListable': '“{{collection}}” তালিকায় দেখানোর কোনো উপায় নেই।',
    'listing.selection': 'বাছাই',
    'listing.selectionDescription':
      'হাতে বাছাই করা, এই ক্রমে। যে ডকুমেন্ট এখনও কেউ পড়তে পারে না, পৃষ্ঠা তৈরির সময় তা বাদ পড়ে।',
    'listing.sort': 'ক্রম',
    'listing.sorts.default': 'সংগ্রহ যেভাবে সাজায়',
    'listing.sorts.newest': 'নতুনগুলি আগে',
    'listing.sorts.oldest': 'পুরোনোগুলি আগে',
    'listing.sorts.title': 'শিরোনাম অনুযায়ী',
    'listing.source': 'দেখান',
    'listing.sources.children': 'এর নিচের পৃষ্ঠাগুলি',
    'listing.sources.collection': 'একটি সংগ্রহ',
    'listing.sources.selection': 'একটি বাছাই',
    'listing.until': 'কবে পর্যন্ত',
    'listing.variant': 'রূপ',
    'listing.variantDescription': 'খালি রাখলে ভিউয়ের ডিফল্ট রূপ নেওয়া হয়।',
    'listing.variantUnknown': '“{{variant}}” নামে কোনো রূপ {{view}} আঁকে না।',
    'listing.view': 'ভিউ',
    'listing.viewNotFed':
      '{{view}} {{collection}} দেখাতে পারে না: এর আইটেমগুলিতে ভিউয়ের দরকারি তথ্য নেই।',
    'listing.viewRequired': 'একটি ভিউ বেছে নিন।',
    'listing.viewUndrawn': 'এখনও কিছুই {{view}} আঁকে না।',
    'listing.views.calendar': 'ক্যালেন্ডার',
    'listing.views.cards': 'কার্ড',
    'listing.views.carousel': 'ক্যারোসেল',
    'listing.views.gallery': 'গ্যালারি',
    'listing.views.list': 'তালিকা',
    'listing.views.map': 'মানচিত্র',
    'listing.views.schedule': 'সময়সূচি',
    'listing.views.timeline': 'সময়রেখা',
    'listing.variants.agenda': 'কর্মসূচি',
    'listing.variants.default': 'ডিফল্ট',
    'listing.variants.month': 'মাসের গ্রিড, ফোনে কর্মসূচি',
    'footer.navigation': 'নেভিগেশন',
    'footer.social': 'সামাজিক মাধ্যম',
    'footer.utility': 'সহায়ক লিঙ্ক',
    'header.ctaFilled': 'ভরাট',
    'header.ctaFilledDescription':
      'প্রধান কাজের জন্য ভরাট। দুটি আহ্বান-বোতাম থাকলে কেবল একটিকে ভরাট করুন — দুটি প্রতিযোগী ভরাট বোতাম দুটিতেই ক্লিক কমানোর সবচেয়ে সাধারণ উপায়।',
    'header.ctaOutline': 'আউটলাইন',
    'header.ctasDescription':
      'বারের ডান দিকে চোখে পড়ার মতো বোতাম। সর্বাধিক দুটি — তৃতীয়টি আর চোখে পড়ে না, মেনুর মতো হয়ে যায়।',
    'header.groupHeadingDescription':
      'কলামের শিরোনাম। ঐচ্ছিক — লেবেলহীন কলামের জন্য খালি রাখুন।',
    'header.groupsDescription': 'ড্রপডাউন ছাড়া সাধারণ লিঙ্কের জন্য গ্রুপগুলি খালি রাখুন।',
    'header.iconDescription': 'ঐচ্ছিক। নিচে আপলোড করা আইকন এর জায়গা নেয়।',
    'header.iconUploadDescription':
      'ঐচ্ছিক। ওপরের আইকনের জায়গা নেয় — প্রতীকচিহ্ন বা লোগোর জন্য ব্যবহার করুন।',
    'header.itemDescriptionDescription':
      'এক লাইন। এটিই মেগা মেনুকে লম্বা তালিকার বদলে কাজের করে তোলে — ক্লিক করার আগেই কেউ জানতে পারেন সেখানে কী পাবেন।',
    'header.labelDescription': 'নেভিগেশন বারের লেখা।',
    'header.linkDescription':
      'ঐচ্ছিক। যে অংশ শুধু একটি প্যানেল খোলে এবং যার নিজস্ব পৃষ্ঠা নেই, তার জন্য খালি রাখুন।',
    'header.noticeDismissibleDescription':
      'দর্শককে এটি বন্ধ করতে দিন। বন্ধ করাটা প্রতিটি ব্রাউজারে এই বিজ্ঞপ্তি ও তার লেখার সঙ্গে মনে রাখা হয়, তাই বার্তা সম্পাদনা করলে সবাই আবার এটি দেখেন।',
    'header.noticeInfo': 'তথ্য',
    'header.noticeToneDescription':
      'খবরের জন্য তথ্য, বন্ধ থাকা বা নিরাপত্তা বিজ্ঞপ্তির জন্য জরুরি। জরুরি ইচ্ছে করেই সাদার ওপর লাল নয়, সাদামাটা — কনট্রাস্ট নিয়ে ডিজাইন সিস্টেমের নোট দেখুন।',
    'header.noticeUrgent': 'জরুরি',
    'header.noticesDescription':
      'হেডারের ওপরের পট্টি, এই ক্রমে একের ওপর এক। ক্রম বদলাতে টেনে আনুন — প্রথম সারি সবার ওপরে দেখায়। বন্ধ থাকা, আবেদন বা অনুষ্ঠানের জন্য; স্থায়ী বিষয়বস্তুর জন্য নয়, তার জায়গা কোনো পৃষ্ঠায়।',
    'header.panelHeadingDescription': 'প্যানেলের ভেতরের ঐচ্ছিক শিরোনাম।',
    'header.panelIntroDescription': 'ঐচ্ছিক। অংশটির পরিচয় দেওয়া এক-দুটি বাক্য।',
    'header.widgetDescription':
      'কলামগুলির পাশে: একটি প্রচার কার্ড, অথবা সবসময় হালনাগাদ থাকা একটি তালিকা — পরের অনুষ্ঠান, সর্বশেষ সংখ্যা। প্যানেলে একটি থাকবে কি না, তা লেআউট বলে।',
    'hero.highImpact': 'বেশি প্রভাব',
    'hero.lowImpact': 'কম প্রভাব',
    'hero.mediaDescription':
      'ছবি বা ভিডিও। ভিডিও শব্দ ছাড়া বারবার চলে, থামানোর কন্ট্রোলসহ, আর যে দর্শকেরা কম নড়াচড়া পছন্দ করেন তাঁদের জন্য নিচের পোস্টার দিয়ে বদলে দেওয়া হয়।',
    'hero.mediumImpact': 'মাঝারি প্রভাব',
    'hero.none': 'কোনোটিই নয়',
    'hero.posterDescription':
      'শুধু তখনই ব্যবহৃত হয় যখন ওপরের পটভূমি একটি ভিডিও। চালানো শুরুর আগে দেখানো হয়, কম-নড়াচড়া সেটিংয়ে ভিডিওর জায়গায়, সরু স্ক্রিনে ও সীমিত ডেটার সংযোগে ভিডিওর বদলে পুরোপুরি, এবং লেখার কনট্রাস্ট-আবরণের মাপ ঠিক করতে মাপা হয় — পোস্টার ছাড়া ভিডিও পটভূমিতে আরও ঘন আবরণ বসে এবং ফোনে কিছুই দেখায় না।',
    'hero.tab': 'হিরো',
    'hero.type': 'ধরন',
    'legal.collectionDescription':
      'শর্তাবলি, গোপনীয়তা ও কুকি নীতি। সারবস্তু বদলালে সংস্করণ বাড়ান - এটিই আবার সম্মতি নেওয়া শুরু করে।',
    'legal.effectiveDescription': 'এই সংস্করণ যে তারিখ থেকে কার্যকর।',
    'legal.slugCharacters': 'শুধু ছোট হাতের অক্ষর, সংখ্যা আর হাইফেন ব্যবহার করুন।',
    'legal.slugOneSegment':
      'পথের শুধু শেষ অংশটি লিখুন — “terms”, “/en/legal/terms” নয়। ভাষা আর /legal/ উপসর্গ নিজে থেকেই যুক্ত হয়।',
    'legal.slugRequired': 'স্লাগ দরকার।',
    'legal.slugSpaced': 'স্লাগের শুরুতে বা শেষে ফাঁকা জায়গা থাকতে পারে না।',
    'legal.typeTaken':
      '“{{value}}” নথি আগে থেকেই আছে। সেটিই সম্পাদনা করুন, অথবা আরেকটি নথির জন্য “অন্যান্য” বেছে নিন।',
    'legal.kindCookies': 'কুকি নীতি',
    'legal.kindDescription':
      'এটি কোন ধরনের ডকুমেন্ট। `terms` বিশেষ: সাইন-আপের সময় ব্যবহারকারীরা এটিই মেনে নেন। শুধু “অন্যান্য” একাধিকবার ব্যবহার করা যায়।',
    'legal.kindOther': 'অন্যান্য',
    'legal.kindPrivacy': 'গোপনীয়তা নীতি',
    'legal.kindTerms': 'ব্যবহারের শর্তাবলি',
    'legal.slugDescription':
      'একটি শব্দ লিখুন: যেমন privacy — কোনো স্ল্যাশ নয়। সাইট এর থেকে পুরো ঠিকানা তৈরি করে, তাই ইংরেজিতে এটি হয় /en/legal/privacy, আর অন্য প্রতিটি ভাষায় একই পথ। প্রকাশের পর এটি বদলাবেন না: বাইরের পরিষেবাগুলি এখানে লিঙ্ক করে।',
    'legal.versionDescription':
      'কেবল সারবস্তুর পরিবর্তনেই বাড়ান। শর্তাবলির ক্ষেত্রে এতে প্রত্যেক ব্যবহারকারীর কাছে আবার সম্মতি চাওয়া হয়, তাই বানান ঠিক করতে এটি ছোঁবেন না।',
    'legal.featureDescription':
      'এই ট্যাগ যে অংশ শুরু করে, সেটি যে ফিচারের কথা বলে। প্রতিটি ভাষার লেখা কী কী বলে, তা যাচাই এই ট্যাগগুলি থেকে পড়ে; পৃষ্ঠায় এর জন্য কিছুই ছাপা হয় না।',
    'legal.featureLabel': 'যা বলে',
    'legal.featureLabels': 'ফিচার ট্যাগ',
    'legal.group': 'আইনি ডকুমেন্ট',
    'legal.placeholderLabel': 'প্লেসহোল্ডার',
    'legal.placeholderLabels': 'প্লেসহোল্ডার',
    'legal.placeholderNoteDescription':
      'এই লেখা সংস্থার নিজের হওয়ার আগে কী বাকি। প্লেসহোল্ডার থাকা ডকুমেন্ট প্রকাশিত হয় না: লেখা শেষ হলে এটি সরিয়ে দিন।',
    'legal.publishRefused': 'প্রকাশের আগে এটি শেষ করুন। {{reasons}}',
    'legal.valueNameDescription':
      'প্ল্যাটফর্ম যে নাম ঠিক করে (প্রতিবার ডকুমেন্ট সংরক্ষণের সময় এটি মান বসায়, যেমন accountRecoveryDays), অথবা সাইটের নিজের কোনোটি (যেমন postalAddress)।',
    'legal.valueDescription':
      'লেখাটি যা বলে। প্ল্যাটফর্মের ঠিক করা নামের ক্ষেত্রে ডকুমেন্ট সংরক্ষণের সময় এটি বসানো হয়; সাইটের নিজের নামের ক্ষেত্রে এখানে, এই ভাষায় লিখুন। খালি বা [বন্ধনীর] মধ্যে থাকলে ডকুমেন্টটি প্রকাশিত হতে পারে না।',
    'legal.check.checking': 'যাচাই করা হচ্ছে…',
    'legal.check.couldNotCheck': 'এই মুহূর্তে যাচাই করা গেল না।',
    'legal.check.dropped': 'বলা আছে, কিন্তু এখন বন্ধ: {{features}}।',
    'legal.check.heading': 'কনফিগারেশনের সঙ্গে মিলিয়ে দেখা',
    'legal.check.moved':
      '{{label}}: এতে লেখা {{stated}}; কনফিগারেশন এখন বলে {{now}}।',
    'legal.check.movedGone':
      '{{label}}: এতে লেখা {{stated}}; সেটিংটি আর প্রযোজ্য নয়।',
    'legal.check.placeholder':
      'এতে এখনও একটি প্লেসহোল্ডার আছে{{where}}: লেখা সংস্থার নিজের হলে এটি সরিয়ে দিন।',
    'legal.check.readyToPublish':
      'প্রকাশে কোনো বাধা নেই, এবং যা চালু আছে তার সবকিছু এতে বলা আছে।',
    'legal.check.refreshed':
      'একটি খসড়ায় কনফিগারেশনের মানগুলি লেখা হয়েছে: পড়ে নিয়ে প্রকাশ করুন।',
    'legal.check.uncovered': 'চালু আছে, কিন্তু বলা নেই: {{features}}।',
    'legal.check.unfilled': 'যে মানগুলি এখনও পূরণ বাকি{{where}}: {{names}}।',
    'legal.check.upToDate':
      'কনফিগারেশন যা ঠিক করে এটি তা-ই বলে, এবং যা চালু আছে তার সবকিছু এতে বলা আছে।',
    'legal.nudges.none': 'এখনও কোনোটি নেই।',
    'legal.nudges.publishCookies': 'কুকি নীতি প্রকাশ করুন',
    'legal.nudges.publishOther': '“{{title}}” প্রকাশ করুন',
    'legal.nudges.publishPrivacy': 'গোপনীয়তা নীতি প্রকাশ করুন',
    'legal.nudges.publishTerms': 'ব্যবহারের শর্তাবলি প্রকাশ করুন',
    'link.appearanceDefault': 'ডিফল্ট',
    'link.appearanceDescription': 'লিঙ্কটি কীভাবে দেখাবে, তা বেছে নিন।',
    'link.appearanceOutline': 'আউটলাইন',
    'link.customUrl': 'কাস্টম URL',
    'link.document': 'যে ডকুমেন্টে লিঙ্ক করবেন',
    'link.internal': 'অভ্যন্তরীণ লিঙ্ক',
    'link.label': 'লেবেল',
    'link.newTab': 'নতুন ট্যাবে খুলুন',
    'link.optionalDescription': 'এই লিঙ্কটি পুরোপুরি বাদ দিতে সব ক্ষেত্র খালি রাখুন।',
    'link.titleDescription': 'লিঙ্কের সারসংক্ষেপ, যা টুলটিপ হিসেবে দেখাবে',
    'link.url': 'URL',
    'panel.poster.alreadySet':
      'একটি পোস্টার আগেই সেট করা আছে। বদলাতে চাইলে আগে সেটি সরান।',
    'panel.poster.alt': 'ভিডিও পটভূমির স্থির ফ্রেম',
    'panel.poster.couldNotLoad': 'ভিডিওর রেকর্ড লোড করা গেল না।',
    'panel.poster.couldNotSave': 'পোস্টারটি মিডিয়া লাইব্রেরিতে সংরক্ষণ করা গেল না।',
    'panel.poster.frameNotDecoded': 'ভিডিওটি এখানে ডিকোড করা গেল না।',
    'panel.poster.frameNotEncoded': 'ফ্রেমটি এনকোড করা গেল না।',
    'panel.poster.generate': 'ভিডিও থেকে পোস্টার তৈরি করুন',
    'panel.poster.generated': 'পোস্টার তৈরি হয়েছে। রাখতে পৃষ্ঠাটি সংরক্ষণ করুন।',
    'panel.poster.generating': 'তৈরি হচ্ছে…',
    'panel.poster.loading': 'ভিডিও লোড হচ্ছে…',
    'panel.poster.noCanvas': 'এই ব্রাউজার ক্যানভাস দিল না।',
    'panel.poster.noFile': 'ওই মিডিয়া আইটেমে কোনো ফাইল নেই।',
    'panel.poster.noId': 'পোস্টার আপলোড হয়েছে, কিন্তু কোনো আইডি ফেরত আসেনি।',
    'panel.poster.notVideo': 'ওপরের পটভূমিটি ভিডিও নয়।',
    'panel.poster.pickVideo': 'আগে ওপরে একটি ভিডিও পটভূমি বেছে নিন।',
    'panel.poster.uploading': 'পোস্টার আপলোড হচ্ছে…',
    'panel.poster.wentWrong': 'কিছু একটা ভুল হয়েছে।',
    'panel.rows.callToAction': 'পদক্ষেপের আহ্বান',
    'panel.rows.columns': ' ({{count}}টি কলাম)',
    'panel.rows.filled': 'ভরাট',
    'panel.rows.navItem': 'নেভিগেশন আইটেম',
    'panel.rows.notice': 'বিজ্ঞপ্তি',
    'panel.rows.outline': 'আউটলাইন',
    'panel.rows.plainLink': ' (সাধারণ লিঙ্ক)',
    'panel.rows.rowItem': 'সারির আইটেম',
    'panel.rows.urgentNotice': 'জরুরি বিজ্ঞপ্তি',
    'formAnswers.answerDescription':
      'এই বিকল্পটি বাছামাত্র দেখানো হয়: এমন প্রশ্নের উত্তর কোথায় আগে থেকেই আছে, এক বাক্যে। দর্শক তবুও লিখতে পারেন।',
    'formAnswers.answerLinkLabelDescription':
      'লিঙ্কের লেখা, যেমন “দোকানে যান”। খালি থাকলে: “পৃষ্ঠাটি খুলুন”।',
    'formAnswers.suggestPagesDescription':
      'দর্শক যখন লম্বা উত্তর লেখেন, তাঁর লেখা শব্দ থেকে সাইটের এমন তিনটি পর্যন্ত পৃষ্ঠা দেখান যেগুলিতে হয়তো উত্তর আগে থেকেই আছে। শব্দগুলি খোঁজা হয়, রাখা হয় না; ফর্ম আগের মতোই পাঠানো হয়।',
    'formAnswers.answerUrlDescription':
      'যে পৃষ্ঠা উত্তর দেয়, সাইটের পথ (/store) বা পুরো ঠিকানা হিসেবে। পথটি দর্শকের ভাষায় খোলে।',
    'formRoutes.deleteRefused':
      'এই ফর্মে জমা পড়া উত্তর ({{count}}) আছে, যা এটি ছাড়া রাখা যায় না। আগে সেগুলো মুছুন, অথবা ফর্মটি রেখে তার পাতাগুলো থেকে সরিয়ে দিন।',
    'formRoutes.equalsDescription':
      'যে উত্তর এটিকে এখানে পাঠায়: কোনো বিকল্পের মান, ক্ষেত্রটি যেভাবে রাখে।',
    'formRoutes.fieldDescription':
      'যে ক্ষেত্রের উত্তর সিদ্ধান্ত নেয়, তার নাম। খালি থাকলে: প্রতিটি জমা।',
    'formRoutes.keepForDescription':
      'মুছে ফেলার আগে একটি জমা কত দিন রাখা হয়: এতে একটি নাম, একটি ঠিকানা আর দর্শকের লেখা থাকে। দিনে একবার যাচাই হয়।',
    'formRoutes.keepFor180': '180 দিন',
    'formRoutes.keepFor30': '30 দিন',
    'formRoutes.keepFor365': 'এক বছর',
    'formRoutes.keepFor730': 'দুই বছর',
    'formRoutes.keepFor90': '90 দিন',
    'formRoutes.keepForForever': 'চিরকাল',
    'formRoutes.localeDescription':
      'যে পৃষ্ঠা থেকে ফর্ম পাঠানো হয়েছে তার ভাষা; প্রাপ্তিস্বীকার এই ভাষাতেই লেখা হয়।',
    'formRoutes.routesDescription':
      'ফর্ম পাঠানো হলে, দর্শক কী বেছেছেন সেই অনুযায়ী, কর্মীদের মধ্যে কাকে লেখা হয়। মেলে এমন প্রতিটি রুট ব্যবহৃত হয়; কোনো ক্ষেত্র ছাড়া রুট প্রতিটি জমার সঙ্গে মেলে। দর্শকের নিজের প্রাপ্তিস্বীকার ওপরের ইমেলগুলির একটি, যা তাঁর দেওয়া ঠিকানায় পাঠানো হয়।',
    'formRoutes.toDescription': 'বিজ্ঞপ্তি কোথায় যায়।',
    'pages.pathDescription':
      'সাইটে পৃষ্ঠাটির ঠিকানা, এর ওপরের পৃষ্ঠার ও নিজের স্লাগ থেকে। কোনো পৃষ্ঠা সরালে বা নাম বদলালে এটি বদলায়, আর নিচের পৃষ্ঠাগুলিও সঙ্গে বদলায়।',
    'pages.slugDescription':
      'পৃষ্ঠার ঠিকানার শেষ অংশ। খালি রাখলে শিরোনাম থেকে নেওয়া হয়; একই ওপরের পৃষ্ঠার নিচের পৃষ্ঠাগুলির মধ্যে অনন্য।',
    'posts.authorsDescription':
      'কে এই পোস্ট সম্পাদনা করতে পারবেন। এটি লেখকের নাম নয়: পাঠক নিচের জীবনীগুলি দেখেন।',
    'posts.bylineDescription': 'পোস্টটি যাঁদের নামে দেখানো হয়।',
    'posts.printedByline': 'জীবনী ছাড়া নাম',
    'posts.printedBylineDescription':
      'যে লেখকের কোনো জীবনী নেই, তাঁর নাম যেমন দেখানো হবে; ওপরের জীবনীগুলির পরে।',
    'redirects.byHand': 'হাতে তৈরি',
    'redirects.byMove': 'সরানো পৃষ্ঠার রেখে যাওয়া',
    'redirects.fromDescription':
      'দর্শকেরা যে পথে আসেন, ভাষা ছাড়া: /visit, /en/visit নয়। এটি প্রতিটি ভাষায় প্রযোজ্য।',
    'redirects.originDescription':
      'হাতে তৈরি, অথবা কোনো পৃষ্ঠা সরানোর সময় প্ল্যাটফর্মের রেখে যাওয়া। প্ল্যাটফর্মের রেখে যাওয়া নিয়ম পৃষ্ঠাটি ফিরে এলে বা ঠিকানাটি অন্য কিছু নিলে নিজে থেকেই মুছে যায়; আপনি এটি বদলালে এটি আপনার, রেখে দেওয়ার জন্য।',
    'search.authors': 'লেখকদের নাম',
    'search.authorsDescription':
      'সমতল করা লেখকদের নাম, “X-এর লেখা নিবন্ধ” খুঁজে পাওয়ার জন্য। সিঙ্কের সময় তৈরি হয়।',
    'search.body': 'মূল লেখা',
    'search.bodyDescription':
      'ডকুমেন্টের মূল অংশ থেকে সমতল সাধারণ লেখা, বিষয়বস্তুর ভেতরে খোঁজার জন্য। সিঙ্কের সময় তৈরি হয় - এখানে সম্পাদনা করলে কিছুই বদলায় না এবং তা মুছে নতুন করে লেখা হবে।',
    'search.collectionDescription':
      'তৈরি করা অনুসন্ধান সূচি। সারিগুলি সিঙ্ক হুক লেখে - এখানে কোনোটি সম্পাদনা করলে কিছুই বদলায় না, এবং মূল ডকুমেন্টটি পরের বার সংরক্ষণের সময় তা মুছে নতুন করে লেখা হয়। কোন সংগ্রহগুলি সূচিবদ্ধ হবে তা বদলানোর পর “পুনরায় সূচিবদ্ধ করুন” বোতাম ব্যবহার করুন।',
    'search.description': 'বিবরণ',
    'search.image': 'ছবি',
    'search.tags': 'ট্যাগ',
    'search.title': 'শিরোনাম',
    'search.wallDescription':
      'মূল ডকুমেন্টের দেখার সীমা, যদি থাকে; খালি মানে সবাই। সিঙ্কের সময় কপি হয়।',
    'tabs.content': 'বিষয়বস্তু',
    'tabs.meta': 'মেটা',
    'widths.full': 'পূর্ণ',
    'widths.half': 'অর্ধেক',
    'widths.oneQuarter': 'এক-চতুর্থাংশ',
    'widths.oneThird': 'এক-তৃতীয়াংশ',
    'widths.threeQuarters': 'তিন-চতুর্থাংশ',
    'widths.twoThirds': 'দুই-তৃতীয়াংশ',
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

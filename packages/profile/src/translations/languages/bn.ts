import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The profile module's panel strings in Bengali, key for key with `en.ts`. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  profile: {
    birthdateDescription:
      'ঐচ্ছিক; দিলে পুরো তারিখ: বছর, মাস ও দিন। পুরোনো রেকর্ডে এর অংশমাত্র থাকতে পারে, যা কর্মীরা এখানে সংশোধন বা মুছে ফেলতে পারেন। এনক্রিপ্ট করে সংরক্ষিত: এখানে এটি দিয়ে অনুসন্ধান, সাজানো বা ফিল্টার করা যায় না, এবং ডেটাবেস ব্যাকআপে এটি প্রকাশ পায় না। তবে একজন অ্যাডমিন এখনও এটি পড়তে পারেন।',
    'contact.addressPrimary': 'প্রাথমিক',
    'contact.addressPrimaryDescription':
      'ডাকযোগে পাঠানো ও কর-সংক্রান্ত চিঠির জন্য ব্যবহৃত হয়।',
    'contact.phonePrimary': 'প্রাথমিক',
    'contact.phonePrimaryDescription':
      'যখন কেবল একটি নম্বর দেখানো যায়, তখন এটিই ব্যবহৃত হয়।',
    'contact.verificationRequestedAtDescription':
      'শেষবার কখন কোড চাওয়া হয়েছিল — অনুরোধের মধ্যবর্তী অপেক্ষার সময় এর ওপর নির্ভর করে।',
    'contact.verifiedDescription':
      'এই নম্বরে পাঠানো একবারের কোড দিয়ে প্রমাণিত। সিস্টেম এটি সেট করে; অন্য উপায়ে যাচাই করা নম্বরের জন্য কর্মীরা এটি হাতে সেট করতে পারেন।',
    deathDateDescription:
      'ব্যক্তির মৃত্যুর তারিখ, জানা থাকলে - কর্মী বা পরিবার যেমন জানিয়েছেন। memorializedAt (কর্মীরা যখন ওপরের স্মরণীয় করার কাজটি সম্পন্ন করেছেন) থেকে আলাদা, যা কয়েক দিন বা সপ্তাহ পরে হতে পারে।',
    deletionRequestedAtDescription:
      'অ্যাকাউন্টধারী নিজে বন্ধ করার অনুরোধ করলে নির্ধারিত হয়, বাতিল বা নিশ্চিত করলে মুছে যায়। শুধু কর্মীদের দেখার চিহ্ন - আসল ক্ষমতা থাকে deletionToken-এ।',
    documentCategoryDescription:
      '“কর রসিদ” বার্ষিক চিঠির কাজটি স্বয়ংক্রিয়ভাবে নির্ধারণ করে, অথবা স্ক্যান করা পুরোনো চিঠি পরে যোগ করার সময় কর্মীরা। বাকি সবকিছু “সাধারণ” থাকে।',
    documentCategoryGeneral: 'সাধারণ',
    documentCategoryTaxReceipt: 'কর রসিদ',
    documentContextDescription: 'ডাউনলোড লিঙ্কের পাশে দেখানো ঐচ্ছিক প্রসঙ্গ।',
    documentDescription:
      'শুধু একজন নির্দিষ্ট সদস্যের নিজের অ্যাকাউন্ট থেকে ডাউনলোড করার ফাইল - কর রসিদ, স্বাক্ষরিত চুক্তি। সর্বজনীন কিছুর জন্য নয়; তার জন্য মিডিয়া ব্যবহার করুন।',
    documentOwnerDescription: 'যে সদস্য এই ফাইলটি দেখতে ও ডাউনলোড করতে পারেন।',
    documentTitleDescription:
      'ডাউনলোডের নাম হিসেবে সদস্যকে দেখানো হয় - “2025 সালের দানের রসিদ”, ফাইলের আসল নাম নয়।',
    documentUploadedByDescription:
      'সাইন ইন করা কর্মী থেকে স্বয়ংক্রিয়ভাবে নির্ধারিত হয়।',
    emailAddressDescription:
      'সব প্রোফাইল জুড়ে অনন্য - পুরো অ্যারেটি ইতিমধ্যে শুধু অ্যাডমিনের জন্য হলেও এটিও কেন তাই, তা emailGroup.ts-এ দেখুন।',
    emailOnePrimary: 'শুধু একটি ইমেল ঠিকানা প্রাথমিক হতে পারে।',
    emailIsPrimaryDescription:
      'এই প্রোফাইলের সাইন-ইন ইমেলের প্রতিফলন। ঠিক একটি সারিতে সত্য - mirrorPrimaryEmail একই লেখায় এটি ও users.email মিলিয়ে রাখে।',
    emailLinkedAccountIdDescription:
      'Better Auth-এর যে `account` সারি (তার নিজের আইডি, প্রদানকারীর accountId নয়) এই ঠিকানাটি শেষবার যাচাই করেছে - একই প্রদানকারীর একাধিক যুক্ত অ্যাকাউন্ট থাকলে কোন ইমেল কোন অ্যাকাউন্টের। সংযোগ বিচ্ছিন্ন করলে `provider`-এর সঙ্গে মুছে যায়।',
    emailProviderApple: 'Apple',
    emailProviderDescription:
      'কোন OAuth প্রদানকারী এই ঠিকানাটি শেষবার যাচাই করেছে, যদি থাকে - “X-এর সঙ্গে যুক্ত” ব্যাজটি এ থেকেই দেখানো হয়। শুধু সিস্টেম নির্ধারণ করে।',
    emailProviderGoogle: 'Google',
    emailsDescription:
      'এই প্রোফাইলের প্রতিটি যাচাইকৃত ঠিকানা। ঠিক একটি প্রাথমিক এবং ওপরের সাইন-ইন ইমেলের প্রতিফলন। সিস্টেম পরিচালিত - সদস্যরা এগুলো অ্যাকাউন্ট পাতা থেকে বদলান, এখানে কখনও নয়।',
    emailVerifiedDescription:
      'ঠিকানাটি নিশ্চিত হলে Better Auth নির্ধারণ করে, অথবা সোশ্যাল সাইন-ইনে প্রদানকারী।',
    erasedAtDescription:
      'POST /api/users/:id/erase দ্বারা নির্ধারিত। এটি থাকা মানে এই সারির ব্যক্তিগত ক্ষেত্রগুলো মুছে ফেলা হয়েছে এবং সারিটি শুধু একটি চিহ্ন হিসেবে আছে।',
    group: 'ব্যক্তি',
    imageDescription: 'সোশ্যাল প্রদানকারীর দেওয়া অবতারের URL। এটি Payload আপলোড নয়।',
    journalCreatedByDescription:
      'কে এটি করেছেন: নথিভুক্ত করার সময় সাইন ইন করা অ্যাকাউন্ট। শেল বা ওয়েবহুক থেকে, অথবা ইমেলে পাঠানো লিঙ্কের মাধ্যমে করা পরিবর্তনের ক্ষেত্রে ফাঁকা।',
    journalDescription:
      'শুধু যোগ করা যায়। কেউই এন্ট্রি সম্পাদনা বা মুছতে পারেন না — ভুল সংশোধন করুন দ্বিতীয় একটি এন্ট্রি দিয়ে।',
    journalDetailDescription:
      'কী ঘটেছে ও কেন: অনুরোধ কীভাবে এসেছে, পরিচয় কীভাবে যাচাই করা হয়েছে, কে অনুমোদন দিয়েছেন। এটি ব্যক্তিগত তথ্য, তথ্য-প্রাপ্তির অনুরোধে প্রকাশযোগ্য, এবং মুছে ফেলার সময় এটি মুছে যায় কিন্তু এন্ট্রিটি থেকে যায়।',
    journalDetailErasedDescription:
      'ব্যক্তির তথ্য মুছে ফেলা হলে এবং এই এন্ট্রির মুক্ত লেখা মুছে দেওয়া হলে নির্ধারিত হয়। ঘটনা ও তার তারিখ ইচ্ছাকৃতভাবে রাখা হয়।',
    journalEventAgeRestricted: 'বয়সসীমার নিচে বলে চিহ্নিত',
    journalEventClosed: 'অ্যাকাউন্ট বন্ধ',
    journalEventClosureRequested: 'বন্ধ করার অনুরোধ',
    journalEventDescription:
      'মুক্ত লেখার বদলে নির্দিষ্ট শব্দভান্ডার, যাতে খতিয়ানটি ফিল্টার করা যায় এবং পুরো ডিপ্লয়মেন্টে একটি ঘটনার একটিই অর্থ হয়।',
    journalEventEmailAdded: 'ইমেল ঠিকানা যোগ হয়েছে',
    journalEventEmailChanged: 'ইমেল ঠিকানা বদলেছে',
    journalEventErased: 'মুছে ফেলা হয়েছে',
    journalEventErasureRequested: 'মুছে ফেলার অনুরোধ (অনুচ্ছেদ 17)',
    journalEventMemorialized: 'স্মরণীয় করা হয়েছে',
    journalEventOther: 'অন্যান্য',
    journalEventPhoneChanged: 'প্রাথমিক ফোন নম্বর বদলেছে',
    journalEventPhoneVerified: 'ফোন নম্বর যাচাই করা হয়েছে',
    journalEventRecordsReassigned: 'রেকর্ড অন্য প্রোফাইলে সরানো হয়েছে',
    journalEventRelationshipChanged: 'সম্পর্ক যোগ বা সরানো হয়েছে',
    journalEventRestored: 'অ্যাকাউন্ট পুনরুদ্ধার করা হয়েছে',
    journalEventRolesChanged: 'ভূমিকা বদলেছে',
    journalEventSarAnswered: 'তথ্য-প্রাপ্তির অনুরোধের উত্তর দেওয়া হয়েছে',
    journalEventTiersChanged: 'স্তর বদলেছে',
    journalUserDescription: 'এই এন্ট্রি যে অ্যাকাউন্ট সম্পর্কে।',
    localeResetFromDescription:
      'সাইন-ইনের সময় এই অ্যাকাউন্টের পছন্দের ভাষা আর সমর্থিত নেই দেখা গেলে স্বয়ংক্রিয়ভাবে নির্ধারিত হয় - অ্যাকাউন্ট পাতার একবারের বিজ্ঞপ্তির জন্য, কোন ভাষা থেকে বদলানো হয়েছে তা রাখে। বিজ্ঞপ্তিটি বাতিল করলে মুছে যায়।',
    memorializedAtDescription:
      'POST /api/users/:id/memorialize দ্বারা নির্ধারিত। অ্যাকাউন্ট ও তার ইতিহাস অক্ষুণ্ণ রেখে সাইন-ইন আটকায় ও মেইলিং বন্ধ করে। এখন কে বিষয়াদি দেখাশোনা করেন, তা তাঁর নিজের অ্যাকাউন্টে একটি “যাঁর বিষয়াদি দেখাশোনা করেন” সম্পর্ক হিসেবে নথিভুক্ত করুন — কখনও লগইনের তথ্য ভাগ করে নয়।',
    mergeDescription:
      'একটি অ্যাকাউন্ট একত্রীকরণ চেষ্টার প্রক্রিয়ার রেকর্ড। mergeUsers.ts এবং এই সংগ্রহের নিজস্ব শীর্ষ মন্তব্য দেখুন।',
    mergeLoserConfirmedAtDescription: 'বাদ পড়া অ্যাকাউন্টের লিঙ্কে কখন ক্লিক করা হয়েছে।',
    mergeLoserDescription:
      'যে অ্যাকাউন্ট একীভূত হয়ে তারপর স্থায়ীভাবে মুছে ফেলা হয়। সেই মুছে ফেলার পর স্বয়ংক্রিয়ভাবে ফাঁকা হয়ে যায় - সংগ্রহের শীর্ষ মন্তব্য দেখুন।',
    mergeLoserEmailSnapshotDescription:
      'অনুরোধের সময় বাদ পড়া অ্যাকাউন্টের প্রাথমিক ঠিকানা - মুছে ফেলার পর সেই অ্যাকাউন্টের পরিচয়ের একমাত্র স্থায়ী চিহ্ন। সংগ্রহের শীর্ষ মন্তব্য দেখুন।',
    mergeNoteDescription:
      'অনুরোধের সময় নেওয়া কর্মীদের ঐচ্ছিক প্রসঙ্গ (ডুপ্লিকেটটি কীভাবে চোখে পড়ল, ইত্যাদি)। মুক্ত লেখা - তথ্য-প্রাপ্তির অনুরোধে প্রকাশযোগ্য, UserJournal.detail-এর মতোই সাবধানতা।',
    mergeRequestedByDescription: 'যে কর্মী এই একত্রীকরণের অনুরোধ শুরু করেছেন।',
    mergeStatusCancelled: 'বাতিল',
    mergeStatusCompleted: 'সম্পন্ন',
    mergeStatusConfirmed: 'নিশ্চিত, চালানোর জন্য প্রস্তুত',
    mergeStatusExpired: 'মেয়াদোত্তীর্ণ',
    mergeStatusPending: 'নিশ্চিতকরণের অপেক্ষায়',
    mergeSurvivorConfirmedAtDescription:
      'টিকে থাকা অ্যাকাউন্টের লিঙ্কে কখন ক্লিক করা হয়েছে।',
    mergeSurvivorDescription: 'একত্রীকরণের পর যে অ্যাকাউন্ট থেকে যায়।',
    mergeSurvivorEmailSnapshotDescription:
      'অনুরোধের সময় টিকে থাকা অ্যাকাউন্টের প্রাথমিক ঠিকানা। `survivor` পূরণ হওয়ার পরেও রাখা হয়, যাতে সেই অ্যাকাউন্ট পরে নিজেই মুছে গেলে বা ঠিকানা বদলালেও রেকর্ডটি পড়া যায়।',
    minorRestrictedAtDescription:
      'জন্মতারিখ অনুযায়ী এই ব্যক্তি ডিপ্লয়মেন্টের বয়সসীমার নিচে হলে স্বয়ংক্রিয়ভাবে নির্ধারিত হয়: বিপণনের সম্মতি প্রত্যাহার করা হয় এবং অ্যাকাউন্টটি চিহ্নিত হয়। এটি সাইন-ইন আটকায় না, এবং প্রাপ্তবয়স্ক হলে নিজে থেকে মুছে যায় না — একজন মানুষ এটি মোছেন, যাতে অ্যাকাউন্টে আবার মেইল পাঠানো যাবে বলে কে সিদ্ধান্ত নিলেন তার রেকর্ড থাকে।',
    nameDescription:
      'নাম বা পদবির যেকোনোটি থাকলে সেগুলো থেকে গঠিত। Better Auth-এর এই ক্ষেত্রটি দরকার এবং সোশ্যাল সাইন-আপে এটি সরাসরি লেখে, তাই এটি ভার্চুয়াল না হয়ে সংরক্ষিত।',
    noteAuthorDescription: 'সাইন ইন করা কর্মী থেকে স্বয়ংক্রিয়ভাবে নির্ধারিত হয়।',
    noteBodyDescription:
      'এমনভাবে লিখুন যেন ব্যক্তি নিজে এটি পড়বেন: ডিফল্টভাবে তিনি পারেন, আর লুকানো থাকলেও তথ্য-প্রাপ্তির অনুরোধে এটি প্রকাশযোগ্য। তথ্যভিত্তিক ও নির্দিষ্ট; চরিত্র নিয়ে কোনো মন্তব্য নয়।',
    noteDescription:
      'কর্মীদের পর্যবেক্ষণ। ডিফল্টভাবে ব্যক্তি দেখতে পান — এমনভাবে লিখুন যেন তিনি পড়বেন, কারণ তিনি পারেন।',
    noteUserDescription: 'এই নোট যে ব্যক্তি সম্পর্কে।',
    noteVisibleToSubjectDescription:
      'ইচ্ছাকৃতভাবে ডিফল্টভাবে চালু। শুধুমাত্র এমন রেকর্ডের জন্য টিক তুলে দিন যা রাখতেই হবে এবং দেখানো যাবে না — সুরক্ষা-সংক্রান্ত বিষয় যার স্পষ্ট উদাহরণ। লুকালেও তথ্য-প্রাপ্তির অনুরোধ থেকে এটি বাদ পড়ে না।',
    pendingLinkAddressDescription: 'যাচাইয়ের অপেক্ষায় থাকা ঠিকানা।',
    pendingLinkOwnerDescription: 'যে প্রোফাইল এই ঠিকানা যোগ করতে চেয়েছে।',
    pendingLinkTokenDescription: 'একবার ব্যবহারযোগ্য - ব্যবহার হলে সারিটি মুছে ফেলা হয়।',
    phoneNumberDescription:
      'নির্ণীত: নিচের ফোন তালিকা থেকে যাচাইকৃত প্রাথমিক নম্বর। SMS কোড এখানেই যায়।',
    phoneNumberVerifiedDescription: 'phoneNumber-এর সঙ্গে নির্ণীত।',
    'pronounOptions.he-him': 'সে (he/him)',
    'pronounOptions.she-her': 'সে (she/her)',
    'pronounOptions.they-them': 'তাঁরা (they/them)',
    pronouns: 'সর্বনাম',
    pronounsDescription: 'এই ব্যক্তি নিজেকে যেভাবে বর্ণনা করেন।',
    relationship: 'সম্পর্ক',
    relationshipNoteDescription:
      'ঐচ্ছিক প্রসঙ্গ। দুজনেরই ব্যক্তিগত তথ্য, তথ্য-প্রাপ্তির অনুরোধে যেকোনো একজনের কাছে প্রকাশযোগ্য: তথ্যভিত্তিক রাখুন।',
    relationships: 'সম্পর্কগুলি',
    relationshipsDescription:
      'শুধু কর্মীদের জন্য। ব্যবহারকারীদের কখনও দেখানো হয় না, এবং কোনো অধিকারই দেয় না — একসঙ্গে দেখা নয়, সাইন-ইন নয়, আর সবচেয়ে বড় কথা কোনো ভূমিকা উত্তরাধিকার নয়।',
    relationshipTypeAffairsHandledBy: 'যিনি বিষয়াদি দেখাশোনা করেন',
    relationshipTypeChildren: 'সন্তান',
    relationshipTypeColleague: 'সহকর্মী',
    relationshipTypeHandlesAffairs: 'যাঁর বিষয়াদি দেখাশোনা করেন',
    relationshipTypeKnows: 'বন্ধু / পরিচিত',
    relationshipTypeParent: 'মা/বাবা',
    relationshipTypeRelatedTo: 'অন্য আত্মীয়',
    relationshipTypeSibling: 'ভাই/বোন',
    relationshipTypeSpouse: 'স্বামী/স্ত্রী বা সঙ্গী',
    tiers: 'স্তর',
    tiersDescription:
      'প্রতিষ্ঠানে ব্যক্তির অবস্থান, যা তাঁর অ্যাকাউন্ট পৃষ্ঠায় তাঁকে এবং কর্মীদের দেখানো হয়, জনসাধারণকে কখনও নয়। একটি স্তর তার উপরের স্তরগুলিও সঙ্গে আনে; সেগুলির একটি সরাতে আগে নীচের স্তরটি সরান।',
    termsAcceptedAtDescription: 'কখন তাঁরা এটি গ্রহণ করেছেন। স্বয়ংক্রিয়ভাবে নির্ধারিত।',
    termsAcceptedVersionDescription:
      'এই ব্যবহারকারী শর্তাবলি ডকুমেন্টের যে সংস্করণ গ্রহণ করেছেন। সাইন-আপের সময় নির্ধারিত - হাতে সম্পাদনা করা হয় না।',
    twoFactorOtpChannelDescription:
      'দ্বিতীয় ধাপের ওয়ান-টাইম কোড কোথায় পাঠানো হয়। SMS অথেনটিকেটর অ্যাপের চেয়ে দুর্বল (সিম সোয়াপ); দেওয়া হয় যাতে অথেনটিকেটর নেই এমন সদস্যেরও একটি দ্বিতীয় ধাপ থাকে।',
    twoFactorOtpChannelEmail: 'ইমেল',
    twoFactorOtpChannelSms: 'প্রাথমিক ফোনে টেক্সট বার্তা (SMS)',
    'users.deviceTimezoneDescription':
      'তাঁর ডিভাইস সর্বশেষ যে সময় অঞ্চল জানিয়েছে; তাঁর নিজের সময় অঞ্চল সেট না থাকলে (স্বয়ংক্রিয় শনাক্তকরণ) ইমেলগুলি এটি ব্যবহার করে। সাইট এটি লেখে, হাতে লেখা হয় না।',
    'users.preferences': 'পছন্দসমূহ',
    'users.preferredLocaleDescription':
      'সাইটটি তাঁরা কোন ভাষায় দেখতে চান। সেট না থাকলে ব্রাউজার থেকে স্বয়ংক্রিয়ভাবে শনাক্ত হয়।',
    'users.publicIdDescription':
      'সিস্টেমের তৈরি বাইরের রেফারেন্স। অনন্য হওয়ার নিশ্চয়তা নেই। কখনো সম্পাদনা করা যায় না।',
    'users.timezoneDescription':
      'IANA সময় অঞ্চলের শনাক্তকারী, যেমন “Asia/Tokyo”। সেট না থাকলে ব্রাউজার থেকে স্বয়ংক্রিয়ভাবে শনাক্ত হয়। তারিখ ও সময় দেখাতে ব্যবহৃত হয়।',
    'panel.merge.cancel': 'এই অনুরোধ বাতিল করুন',
    'panel.merge.cancelled': 'বাতিল হয়েছে। নতুন অবস্থা দেখতে পাতাটি আবার লোড করুন।',
    'panel.merge.cancelling': 'বাতিল করা হচ্ছে…',
    'panel.merge.couldNotCancel': 'এই অনুরোধ বাতিল করা যায়নি। আবার চেষ্টা করুন।',
    'panel.merge.couldNotStart': 'একত্রীকরণ শুরু করা যায়নি।',
    'panel.merge.discarded': 'বাদ দেওয়া হয়েছে: {{items}}।',
    'panel.merge.emailsSent':
      'দুটি ঠিকানাতেই নিশ্চিতকরণ ইমেল পাঠানো হয়েছে। দুজনেই নিশ্চিত না করা পর্যন্ত কিছুই একত্র হয় না — ব্যবহারকারী একত্রীকরণের অনুরোধে নতুন সারিটি দেখুন।',
    'panel.merge.emailsFailed':
      'একত্রীকরণের অনুরোধ তৈরি হয়েছে, কিন্তু নিশ্চিতকরণ ইমেল পাঠানো যায়নি: {{sides}}। ক্লিকের অপেক্ষা করার আগে মেইল লগ দেখুন।',
    'panel.merge.execute': 'একত্রীকরণ চালান',
    'panel.merge.executeDescription':
      'দুটি অ্যাকাউন্টই ইমেলে নিশ্চিত করেছে। এটি ফেরানো যায় না — চালানো হলে বাদ পড়া অ্যাকাউন্টটি স্থায়ীভাবে মুছে ফেলা হয়। আপনি যে এখনই এই দুটি অ্যাকাউন্টকেই বোঝাচ্ছেন, তা নিশ্চিত করতে প্রতিটি অ্যাকাউন্টের বর্তমান ইমেল ঠিকানা লিখুন (এই অনুরোধ তৈরির সময় যা ছিল, তা না-ও হতে পারে)।',
    'panel.merge.executeHeading': 'এই একত্রীকরণ চালান',
    'panel.merge.failed': 'একত্রীকরণ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।',
    'panel.merge.inProgress':
      'এই অ্যাকাউন্টগুলোর একটির একত্রীকরণের অনুরোধ ইতিমধ্যে চলছে।',
    'panel.merge.loserEmailPlaceholder': 'বাদ পড়া অ্যাকাউন্টের বর্তমান ইমেল',
    'panel.merge.loserLabel': 'ডুপ্লিকেট অ্যাকাউন্টের ইমেল',
    'panel.merge.loserPlaceholder': 'duplicate-account@example.com',
    'panel.merge.merged': 'একত্র হয়েছে। বাদ পড়া অ্যাকাউন্টটি আর নেই।',
    'panel.merge.merging': 'একত্র করা হচ্ছে…',
    'panel.merge.noteLabel': 'নোট (ঐচ্ছিক)',
    'panel.merge.notePlaceholder':
      'ঐচ্ছিক নোট — ডুপ্লিকেটটি কীভাবে চোখে পড়ল, ইত্যাদি।',
    'panel.merge.reload': 'পাতাটি আবার লোড করুন — অনুরোধটি এখন সম্পন্ন।',
    'panel.merge.repointed': 'নতুন করে যুক্ত করা হয়েছে: {{items}}।',
    'panel.merge.start': 'একত্রীকরণ শুরু করুন',
    'panel.merge.startDescription':
      'এই অ্যাকাউন্টটি থাকবে। অন্য (ডুপ্লিকেট) অ্যাকাউন্টের ইমেল লিখুন — দুটি ঠিকানাই ইমেলে নিশ্চিত না করা এবং তারপর একজন কর্মী না চালানো পর্যন্ত কিছুই একত্র হয় না।',
    'panel.merge.startHeading': 'একটি ডুপ্লিকেট অ্যাকাউন্ট এটির সঙ্গে একত্র করুন',
    'panel.merge.starting': 'শুরু হচ্ছে…',
    'panel.merge.survivorEmailPlaceholder': 'টিকে থাকা অ্যাকাউন্টের বর্তমান ইমেল',
    'panel.verification.alreadyVerified':
      'এই ঠিকানাটি এইমাত্র যাচাই হয়েছে — কিছু পাঠানো হয়নি।',
    'panel.verification.couldNotSend': 'পাঠানো যায়নি। আবার চেষ্টা করুন।',
    'panel.verification.resend': 'যাচাইকরণ ইমেল আবার পাঠান',
    'panel.verification.sending': 'পাঠানো হচ্ছে…',
    'panel.verification.sent': 'পাঠানো হয়েছে',
    'panel.verification.sentNote': 'পাঠানো হয়েছে। পৌঁছাতে কয়েক মিনিট লাগতে পারে।',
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

import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The publication module's panel strings in Bengali, key for key with `en.ts`. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  publication: {
    group: 'প্রকাশনা',
    'access.copiedDescription': 'প্রকাশনা থেকে নেওয়া; সেখানে বদলান।',
    'access.description':
      'কে এই প্রকাশনা পড়তে ও ডাউনলোড করতে পারবেন: সবাই, সাইন ইন করা যে-কেউ, অথবা সীমিত প্রকাশনার ক্ষেত্রে যাঁর `publication.readRestrictedPublications` আছে, যা সাইট তার নিজের কোনো ভূমিকায় যুক্ত করে। যিনি প্রকাশনা দেখাশোনা করেন, তিনি সবসময় পড়তে পারেন।',
    'access.member': 'সাইন ইন করা যে-কেউ',
    'access.public': 'সবাই',
    'access.restricted': 'সীমিত: যাঁর publication.readRestrictedPublications আছে',
    printedByline: 'জীবনী ছাড়া নাম',
    printedBylineDescription:
      'যে লেখকের কোনো জীবনী নেই, তাঁর নাম যেমন ছাপা হবে; ওপরের জীবনীগুলির পরে।',
    printedBylineName: 'নাম',
    kindUnknown: '“{{kind}}” নামে কোনো ধরন দেওয়া হয় না।',
    'kinds.periodical': 'সাময়িকী',
    'publications.authorsDescription':
      'পুরো প্রকাশনা কে সম্পাদনা করতে পারবেন। এটি লেখকের নাম নয়: পাঠক উপরের জীবনীগুলি দেখেন।',
    'publications.bylineDescription':
      'পুরো প্রকাশনা যাঁদের নামে ছাপা হয়; লেখাগুলি নিজেদের লেখকের নাম দেয়।',
    'publications.collectionDescription':
      'একটি সংখ্যা, বই, পাঠক্রম বা প্রতিবেদন, ওয়েবে লেখা ধরে ধরে পড়া হয়; প্রকাশের সময় একটি ePub তৈরি হয়।',
    'publications.coverDescription':
      'ল্যান্ডিং পৃষ্ঠায় এবং ePub-এর প্রচ্ছদ হিসেবে দেখানো হয়।',
    'publications.deleteRefused':
      'এই প্রকাশনার এখনও ফাইল ({{count}}) আছে, যা এটি ছাড়া রাখা যায় না। আগে এর ফাইলগুলো মুছুন।',
    'publications.editionDescription':
      'পাঠকেরা যেভাবে সংস্করণটি চেনেন: “2026”, “বসন্ত 2026”।',
    'publications.epubStaleDescription':
      'ePub তৈরির পর কোনো লেখা বদলালে সেট হয়; পরের বার তৈরি না হওয়া পর্যন্ত ডাউনলোড বন্ধ থাকে।',
    'publications.originalDescription':
      'মুদ্রিত সংস্করণ, তৈরি করা ePub-এর বদলে ডাউনলোড হিসেবে দেওয়া হয়।',
    'publications.provenanceAuthored': 'এখানেই লেখা',
    'publications.provenanceDescription':
      'ডিজিটাইজ করা প্রকাশনা তার মূল ফাইলটিকেই ডাউনলোড হিসেবে রাখে: মুদ্রিত সংস্করণটিই প্রুফ দেখা রূপ।',
    'publications.provenanceDigitized': 'মুদ্রিত সংস্করণ থেকে ডিজিটাইজ করা',
    'publications.summaryDescription': 'ল্যান্ডিং পৃষ্ঠায় সম্পাদকীয় ভূমিকা।',
    'publications.tabDownload': 'ডাউনলোড',
    'publications.tabPublication': 'প্রকাশনা',
    'publications.volumeDescription': 'খণ্ড বা সংখ্যার নম্বর, যেমন ছাপা আছে: “50”।',
    'entries.authorsDescription':
      'এই লেখা কে সম্পাদনা করতে পারবেন। এটি লেখকের নাম নয়: পাঠক উপরের জীবনীগুলি দেখেন।',
    'entries.bylineDescription': 'লেখাটি যাঁদের নামে ছাপা হয়।',
    'entries.collectionDescription':
      'কোনো প্রকাশনার একটি প্রবন্ধ, অধ্যায় বা পাঠ। ক্রম ও বিন্যাস সূচিপত্র ঠিক করে; কে পড়তে পারবেন, তা ঠিক করে প্রকাশনা।',
    'entries.pageRangeDescription':
      'মুদ্রিত সংস্করণের যে পৃষ্ঠাগুলি থেকে এটি নেওয়া, যাতে পর্যালোচক ও পাঠক মিলিয়ে দেখতে পারেন: “12–15”।',
    'entries.partDescription': 'এটি ধারাবাহিকের কোন পর্ব।',
    'entries.pathDescription': 'প্রকাশনার ভেতরে স্লাগের পথ, ওপরের লেখাগুলির ধারা থেকে।',
    'entries.provenanceAuthored': 'এখানেই লেখা',
    'entries.provenanceExtracted': 'মুদ্রিত সংস্করণ থেকে নেওয়া',
    'entries.seriesDescription': 'এটি যে ধারাবাহিক রচনার অংশ, যদি হয়।',
    'entries.slugDescription':
      'খালি রাখলে শিরোনাম থেকে নেওয়া হয়; একই ওপরের লেখার নিচে প্রকাশনার লেখাগুলির মধ্যে অনন্য।',
    'entries.standfirstDescription': 'শিরোনামের নিচের লাইন: লেখাটি কী নিয়ে।',
    'entries.tabAttribution': 'কৃতিত্ব',
    'entries.tabEntry': 'লেখা',
    'entries.tabProvenance': 'উৎস',
    'series.collectionDescription':
      'একাধিক সংখ্যা বা খণ্ড জুড়ে চলা একটি ধারাবাহিক রচনা, যাতে একটি পর্ব খুঁজে পাওয়া পাঠক বাকিগুলিও পান।',
    'files.collectionDescription':
      'কোনো প্রকাশনার ডাউনলোডগুলি। তৈরি করা ePub প্ল্যাটফর্ম লেখে; মূল সংস্করণ এখানে আপলোড করে প্রকাশনায় তার নাম দেওয়া হয়।',
    'files.contentHashDescription':
      'যে লেখাগুলি থেকে ePub তৈরি হয়েছে, তাদের একটি সারসংক্ষেপ-হ্যাশ।',
    'files.kindEpub': 'তৈরি করা ePub',
    'files.kindOriginal': 'মূল সংস্করণ',
    'files.localeDescription': 'তৈরি করা ePub যে ভাষায়।',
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

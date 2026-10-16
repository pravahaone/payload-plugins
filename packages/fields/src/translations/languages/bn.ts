import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** Bengali; the titles as the site words them. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  'payload-fields': {
    additionalName: 'মধ্যনাম',
    addressAppleMapsAuid: 'Apple Maps AUID',
    addressApplied: 'Google-এর প্রস্তাবিত ঠিকানা বসানো হয়েছে।',
    addressApply: 'প্রস্তাবিত ঠিকানা বসান',
    addressChecking: 'যাচাই করা হচ্ছে…',
    addressCity: 'শহর',
    addressConfirmed: 'নিশ্চিত হয়েছে।',
    addressConfirmedTag: '✓ নিশ্চিত',
    addressCouldNotCheck:
      'এই মুহূর্তে যাচাই করা গেল না (Address Validation কনফিগার করা নেই বা পাওয়া যাচ্ছে না)।',
    addressCountry: 'দেশ',
    addressExtended: 'ফ্ল্যাট / স্যুট / ইউনিট',
    addressExtendedPlaceholder: 'ফ্ল্যাট 4B',
    addressGoogleMapsPlaceId: 'Google Maps Place ID',
    addressLastChecked: ' — শেষ যাচাই {{when}}',
    addressLatitude: 'অক্ষাংশ',
    addressLoadingMaps: 'Google Maps লোড হচ্ছে…',
    addressLongitude: 'দ্রাঘিমাংশ',
    addressNeedsReviewTag: '⚠ পর্যালোচনা দরকার',
    addressPartsUnconfirmed: 'এই ঠিকানার কিছু অংশ নিশ্চিত করা যায়নি।',
    addressPostalCode: 'ডাক কোড',
    addressRow: 'ঠিকানা {{number}}',
    addressRowWith: 'ঠিকানা {{number}}: {{detail}}',
    addressSearchHint:
      'ঐচ্ছিক — কোনো প্রস্তাব বেছে নিলে নিচের ক্ষেত্রগুলি পূরণ হয়ে যায়। চাইলে এর বদলে নিজে হাতে ঠিকানা লিখতে পারেন।',
    addressSearchLabel: 'ঠিকানা খুঁজুন',
    addressState: 'রাজ্য / প্রদেশ',
    addressStreet: 'রাস্তার ঠিকানা',
    addressStreetPlaceholder: '1234, মেইন রোড',
    addressSuggests: 'Google-এর প্রস্তাব: {{address}}',
    addressUnconfirmed: 'নিশ্চিত নয়: {{parts}}।',
    addressValidate: 'ঠিকানা যাচাই করুন',
    addressValidationHint:
      'ঐচ্ছিক — উপরের ক্ষেত্রগুলি Google Address Validation দিয়ে মিলিয়ে দেখে। ফল যা-ই হোক, সংরক্ষণ কখনো আটকায় না।',
    addressValidationLabel: 'ঠিকানা যাচাই',
    dataURLChoose: 'একটি ফাইল বেছে নিন',
    dataURLInvalid: 'ফাইলটি ছবি হিসেবে পড়া যায়নি।',
    dataURLPreview: 'প্রিভিউ',
    dataURLRemove: 'সরান',
    dataURLTooLarge: 'ফাইলটি {{size}} KB-এর বেশি।',
    dataURLTypeRefused: 'এই ধরনগুলোর একটির ফাইল বেছে নিন: {{types}}।',
    dayFriday: 'শুক্রবার',
    dayMonday: 'সোমবার',
    daySaturday: 'শনিবার',
    daySunday: 'রবিবার',
    dayThursday: 'বৃহস্পতিবার',
    dayTuesday: 'মঙ্গলবার',
    dayWednesday: 'বুধবার',
    familyName: 'পদবি',
    givenName: 'নাম',
    honorificPrefix: 'উপাধি',
    honorificSuffix: 'প্রত্যয়',
    hours: 'সময়সূচি',
    hoursCloses: 'বন্ধ হয়',
    hoursDays: 'দিন',
    hoursNote: 'নোট',
    hoursOpens: 'খোলে',
    hoursRowDescription:
      'প্রতিটি সারিতে থাকে কোন দিন ও কোন সময়; একটি নোট বলে সারিটি কীসের জন্য।',
    hoursTime: 'সময় লেখা হয় HH:MM আকারে, 24 ঘণ্টার হিসেবে: 09:30, 17:00।',
    phoneCountry: 'দেশ',
    phoneCountryDescription:
      'সংরক্ষণের সময় নম্বর থেকে বসে; অন্য দেশের নম্বর + ও তার কোড দিয়ে লিখুন।',
    phoneExt: 'এক্সটেনশন',
    phoneNumber: 'ফোন নম্বর',
    phoneRow: 'ফোন {{number}}',
    phoneRowWith: 'ফোন {{number}}: {{detail}}',
    suffixJr: 'জুনিয়র',
    suffixPhd: 'পিএইচডি',
    suffixSr: 'সিনিয়র',
    titleDr: 'ডঃ',
    titleMr: 'শ্রী',
    titleMrs: 'শ্রীমতী',
    titleMs: 'সুশ্রী',
    titleProf: 'অধ্যাপক',
    titleRev: 'রেভারেন্ড',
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

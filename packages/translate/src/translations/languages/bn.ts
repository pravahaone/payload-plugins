import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The translate module's panel strings in Bengali, key for key with `en.ts`. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  translate: {
    sourceUpdatedAtDescription:
      'ডিফল্ট লোকেলে এই ডকুমেন্টটি শেষ কবে সংরক্ষণ করা হয়েছে। স্বয়ংক্রিয়ভাবে সেট হয় - সম্পাদনা করা যায় না।',
    localeSyncedAtDescription:
      'এই লোকেলটি শেষ কবে সংরক্ষণ করা হয়েছে - কারও হাতের সম্পাদনায় বা স্বয়ংক্রিয় অনুবাদের কাজে। অনুবাদ পুরোনো হয়ে থাকতে পারে কি না, তা চিহ্নিত করতে sourceUpdatedAt-এর সঙ্গে তুলনা করা হয়। স্বয়ংক্রিয়ভাবে সেট হয় - সম্পাদনা করা যায় না।',
    refresh: '{{source}} থেকে আবার অনুবাদ করুন',
    refreshCancel: 'বাতিল করুন',
    refreshConfirm: 'আবার অনুবাদ করুন',
    refreshFailed:
      'অনুবাদের অনুরোধ করা গেল না। আবার চেষ্টা করুন, অথবা যিনি সাইটটি চালান তাঁকে জিজ্ঞাসা করুন।',
    refreshLive:
      'এই ডকুমেন্টের কোনো খসড়া নেই: নতুন {{locale}} অনুবাদ লেখা হওয়ামাত্র বর্তমানটির জায়গা নেবে। আবার অনুবাদ করবেন?',
    refreshQueuedDraft:
      'অনুরোধ করা হয়েছে। কয়েক মিনিটের মধ্যে {{locale}} অনুবাদের একটি খসড়া আসবে: সংস্করণসমূহ-এ প্রকাশিতটির সঙ্গে তুলনা করুন, তারপর প্রকাশ করুন।',
    refreshQueuedLive:
      'অনুরোধ করা হয়েছে। কয়েক মিনিটের মধ্যে {{locale}} অনুবাদটি বদলে যাবে।',
    needsReview:
      '⚠ পর্যালোচনা দরকার — এই লোকেল শেষবার অনুবাদ বা সম্পাদনার পর {{source}} বিষয়বস্তু বদলেছে।',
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

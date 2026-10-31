import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The payment module's panel strings in Bengali, key for key with `en.ts`. */
export const bnTranslations: PluginDefaultTranslationsObject = {
  payment: {
    group: 'পেমেন্ট',
    'bankFeed.account': '{{institution}} ••{{last4}}',
    'bankFeed.cancelled': 'কিছুই যুক্ত করা হয়নি।',
    'bankFeed.fetchFailed':
      '{{account}}: শেষ চেষ্টায়, {{when}}, Stripe ব্যাংক থেকে এটি আনতে পারেনি। ইনবক্সে Stripe-এর কাছে আগে যা ছিল তা-ই দেখানো হচ্ছে।',
    'bankFeed.fetchedAt': 'ব্যাংক থেকে শেষবার আনা হয়েছে {{when}}।',
    'bankFeed.intro':
      'সংস্থার নিজস্ব অ্যাকাউন্ট, প্রতি ঘণ্টায় Stripe-এর মাধ্যমে ইনবক্সে পড়া হয়, অপেক্ষমাণ পেমেন্টসহ। ব্যাংকের লগইন দেওয়া হয় Stripe-এর উইন্ডোতে, ব্যাংকের পাতায়; সাইট কখনও তা দেখে না।',
    'bankFeed.link': 'একটি ব্যাংক অ্যাকাউন্ট যুক্ত করুন',
    'bankFeed.linked': 'যুক্ত হয়েছে। এর পেমেন্ট কয়েক মিনিটের মধ্যে আসবে।',
    'bankFeed.linking': 'Stripe খোলা হচ্ছে…',
    'bankFeed.loadFailed': 'ব্যাংক ফিড পড়া যায়নি।',
    'bankFeed.menu': 'ব্যাংক ফিড',
    'bankFeed.mayNotLink':
      'সংস্থার অর্থ কোথায় যাবে যিনি ঠিক করেন, অ্যাকাউন্ট যুক্ত করা তাঁরই কাজ।',
    'bankFeed.none': 'কোনো অ্যাকাউন্ট যুক্ত নেই: শুধু ব্যাংক এক্সপোর্ট পড়া হলেই পেমেন্ট আসে।',
    'bankFeed.noneNotice':
      'ব্যাংক ফিড কোনো অ্যাকাউন্ট পড়ছে না। তালিকার মেনু, ব্যাংক ফিড থেকে সংস্থার অ্যাকাউন্ট যুক্ত করুন; ততদিন ব্যাংকের এক্সপোর্ট পড়ুন।',
    'bankFeed.notRead':
      '{{account}} আর পড়া হচ্ছে না: ব্যাংকের সম্মতির মেয়াদ শেষ হয়েছে বা সংযোগ বিচ্ছিন্ন হয়েছে। তালিকার মেনু, ব্যাংক ফিড থেকে আবার যুক্ত করুন।',
    'bankFeed.read': 'এখনই পড়ুন',
    'bankFeed.readQueued': 'পড়া শুরু হচ্ছে; এক মিনিটের মধ্যে তালিকা ভরে যাবে।',
    'bankFeed.reading': 'অনুরোধ করা হচ্ছে…',
    'bankFeed.statusActive': 'পড়া হচ্ছে',
    'bankFeed.statusDisconnected': 'বিচ্ছিন্ন',
    'bankFeed.statusInactive': 'পড়া হচ্ছে না',
    'incomingPayments.allocationAttached': 'সংযুক্ত',
    'incomingPayments.allocationCreated': 'তৈরি',
    'incomingPayments.allocationSettled': 'নিষ্পন্ন',
    'incomingPayments.allocationsDescription':
      'এই পেমেন্টটি কীসের জন্য ছিল বলে কেউ নিশ্চিত করেছেন।',
    'incomingPayments.amountDescription': 'মুদ্রার ক্ষুদ্রতম এককে।',
    'incomingPayments.collectionDescription':
      'ব্যাংক এক্সপোর্ট বা প্রসেসরের রিপোর্ট থেকে পড়া পেমেন্ট, প্রতিটি কেউ নিজে সেই দান, নিবন্ধন বা অর্ডারে বরাদ্দ করেন যার জন্য তা ছিল; এবং প্রসেসরের করা যেসব ফেরত কাউকে দেখতে হবে, প্রতিটি নিষ্পত্তি হলে সরিয়ে রাখা হয়।',
    'incomingPayments.feeDescription': 'উৎস যা কেটে রেখেছে, উৎস যেখানে তা জানায়।',
    'incomingPayments.identityDescription':
      'পরিশোধকারী এক বানানে, উৎস যেভাবে চেনে; নিশ্চিত করা মিল এটি দিয়েই মনে রাখা হয়।',
    'incomingPayments.ignoredReasonDescription':
      'কেন কিছু বরাদ্দ করা হয়নি: সংস্থার নিজের অ্যাকাউন্টগুলোর মধ্যে ট্রান্সফার, নাম বলার মতো দাতা নেই এমন অনুদান; ফেরতের ক্ষেত্রে, এ নিয়ে কী করা হয়েছে।',
    'incomingPayments.kindDescription':
      'যে পেমেন্ট এসেছে, অথবা প্রসেসরের মাধ্যমে যে অর্থ ফেরত গেছে।',
    'incomingPayments.kindPayment': 'প্রাপ্ত পেমেন্ট',
    'incomingPayments.kindRefund': 'ফেরত দেওয়া অর্থ',
    'incomingPayments.memoDescription': 'পরিশোধকারী যা লিখেছেন, উৎস যেখানে তা রাখে।',
    'incomingPayments.plural': 'আগত পেমেন্টগুলি',
    'incomingPayments.rawDescription': 'উৎস যেমন দিয়েছে, তেমন সারি।',
    'incomingPayments.referenceDescription': 'পেমেন্টের রেফারেন্স, উৎস যেখানে দেয়।',
    'incomingPayments.reversesDescription':
      'ফেরত দেওয়া পেমেন্টটি যে রেকর্ডগুলোর জন্য দেওয়া হয়েছিল, এবং প্রতিটিতে তার কতটা আছে।',
    'incomingPayments.singular': 'আগত পেমেন্ট',
    'incomingPayments.sourceKeyDescription':
      'উৎস আবার পড়া হলে কী দেখে বোঝা যায় এটি একই পেমেন্ট।',
    'incomingPayments.statusAllocated': 'বরাদ্দ করা',
    'incomingPayments.statusIgnored': 'উপেক্ষিত',
    'incomingPayments.statusSuggested': 'প্রস্তাবিত',
    'incomingPayments.statusUnmatched': 'মেলেনি',
    'incomingPayments.ruleDescription':
      'কারও হাত ছাড়াই বরাদ্দ: যে নিয়মে তা হয়েছে। সদস্য এই পেমেন্টের নম্বর জানিয়েছিলেন এবং আর কিছু এটির দাবি করেনি।',
    'incomingPayments.ruleReportedReference': 'সদস্যের জানানো নম্বর',
    'inbox.allocate': 'বরাদ্দ নিশ্চিত করুন',
    'inbox.allocated': 'বরাদ্দ হয়েছে।',
    'inbox.allocating': 'নিশ্চিত করা হচ্ছে…',
    'inbox.allocateHeading': 'এই পেমেন্টটি কীসের জন্য ছিল',
    'inbox.amount': 'পরিমাণ',
    'inbox.backToPayer': 'ইনবক্স যেভাবে পড়েছে, সেই পরিশোধকারীতে ফিরে যান',
    'inbox.candidateAttach': 'আগেই লেখা হয়েছে',
    'inbox.candidateReference': 'সদস্য এই নম্বরটি জানিয়েছেন',
    'inbox.candidateReported': 'একজন সদস্য এরকম একটি পেমেন্টের কথা জানিয়েছেন',
    'inbox.chooseMember': 'সদস্য বেছে নিন',
    'inbox.chooseOtherMember': 'অন্য সদস্য বেছে নিন',
    'inbox.chosenMember': 'আপনার বেছে নেওয়া {{member}}-এর জন্য প্রস্তাবিত।',
    'inbox.exportFile': 'ব্যাংক যেমন দেয় তেমন এক্সপোর্ট (CSV)',
    'inbox.exportIntro':
      'এক্সপোর্ট যতবারই পড়া হোক, প্রতিটি পেমেন্ট একবারই নথিভুক্ত হয়; বিবরণীর অন্য সারিগুলো গোনা হয় এবং বাদ দেওয়া হয়।',
    'inbox.failed': 'এটি সম্পন্ন হয়নি।',
    'inbox.ignoredBecause': 'সরিয়ে রাখা হয়েছে: {{reason}}',
    'inbox.nothingOffered':
      'এই পেমেন্টের জন্য কিছুই প্রস্তাবিত নয়। যে সদস্যের কাছ থেকে এসেছে তাঁকে বেছে নিন, অথবা এটি সরিয়ে রাখুন।',
    'inbox.owing': '{{amount}} বকেয়া',
    'inbox.partsAddUp': '{{total}}-এর মধ্যে {{allocated}} বরাদ্দ',
    'inbox.restIsGift': 'সদস্য বাকিটা দান হিসেবে নিতে বলেছেন',
    'inbox.payerByEmail': 'পরিশোধকারীর ইমেলটি {{member}}-এর।',
    'inbox.payerByPairing': 'পরিশোধকারীকে {{member}} হিসেবে মনে রাখা হয়েছে।',
    'inbox.payerIntermediary':
      'এই পরিশোধকারী অন্যদের হয়ে পরিশোধ করেন: এই পেমেন্ট কোন সদস্যের জন্য তা বেছে নিন।',
    'inbox.payerUnknown': 'পরিশোধকারী কে, ইনবক্স তা জানে না।',
    'inbox.profile': 'ব্যাংক',
    'inbox.read': 'এক্সপোর্ট পড়ুন',
    'inbox.readExport': 'একটি ব্যাংক এক্সপোর্ট পড়ুন',
    'inbox.readFailed': 'এক্সপোর্টটি পড়া যায়নি।',
    'inbox.readResult':
      '{{created}}টি নতুন, {{duplicates}}টি আগেই ইনবক্সে আছে, অন্য {{unrecognized}}টি সারি বাদ দেওয়া হয়েছে।',
    'inbox.readApplied':
      '{{applied}}টি একজন সদস্যের জানানো নম্বরের সঙ্গে মিলেছে এবং বরাদ্দ করা হয়েছে।',
    'inbox.reading': 'পড়া হচ্ছে…',
    'inbox.refundAside':
      'ফেরত বরাদ্দ করা হয় না: এ নিয়ে কী করা হয়েছে লিখে এটি সরিয়ে রাখুন।',
    'inbox.remember':
      'এই পরিশোধকারীকে {{member}} হিসেবে মনে রাখুন, যাতে তাঁর পরের পেমেন্ট নিজে থেকেই মেলে',
    'inbox.reopen': 'আবার হাতে নিন',
    'inbox.reopened': 'আবার হাতে নেওয়া হয়েছে।',
    'inbox.setAside': 'সরিয়ে রাখুন',
    'inbox.setAsideDone': 'সরিয়ে রাখা হয়েছে।',
    'inbox.setAsideHeading': 'এখানকার কোনো কিছুর জন্য নয়',
    'inbox.setAsideReason':
      'কারণ: সংস্থার নিজের অ্যাকাউন্টগুলোর মধ্যে ট্রান্সফার, নাম বলার মতো দাতা নেই এমন অনুদান',
    'inbox.use': 'ব্যবহার করুন',
    'instructions.bankDetailsDescription':
      'সর্বজনীন পাতায় রাউটিং ও অ্যাকাউন্ট নম্বর থাকলে সেখান থেকেই চেক ও ডেবিট প্রতারণা শুরু হয়। সংস্থা সিদ্ধান্ত নিয়ে থাকলে তবেই এগুলো প্রকাশ করুন।',
    'instructions.bankDetailsOnRequest': 'অনুরোধ করলে দেওয়া হয়',
    'instructions.bankDetailsPublished': 'প্রকাশিত',
    'instructions.changedByDescription':
      'অর্থ কোথায় পাঠানো হবে তা শেষবার কে বদলেছেন। সাইট নির্ধারণ করে।',
    'instructions.contactDescription':
      'বিবরণের জন্য কাকে জিজ্ঞাসা করতে হবে: একটি ইমেল ঠিকানা বা ফোন।',
    'instructions.globalDescription':
      'কার্ড প্রসেসরের মাধ্যমে না গিয়ে মানুষ কোথায় অর্থ পাঠান। যে পদ্ধতির কোনো সারি নেই তা দেওয়া হয় না।',
    'instructions.handleDescription':
      'যে ইমেল ঠিকানা বা ফোন নম্বরে Zelle পেমেন্ট যায়।',
    'instructions.linkDescription': 'যেখানে কেউ পেমেন্ট করেন, বা আরও পড়েন।',
    'instructions.mailToDescription':
      'চেক যেখানে ডাকে পাঠানো হয়, প্রতি লাইনে ঠিকানার এক লাইন। ফাঁকা রাখলে, সেই আইনি সত্তার ডাক ঠিকানা।',
    'instructions.linkHttps': 'লিংক https:// দিয়ে শুরু হয়।',
    'instructions.nameRequired': 'পেমেন্টের এই উপায়ের নাম কী, তা লিখুন।',
    'instructions.oneRowEach':
      'প্রতিটি উপায়ের একটিই সারি; শুধু “অন্যান্য” একাধিকবার থাকতে পারে।',
    'instructions.paypalNeedsLink': 'PayPal-এর সারির জন্য তার লিংক দরকার।',
    'instructions.nameDescription': 'পেমেন্টের এই উপায়ের নাম, মানুষ যেভাবে পড়বেন।',
    'instructions.noteDescription':
      'আপনার নিজের একটি ছোট মন্তব্য, প্রতিটি ভাষায় (“এভাবে দিলে আমাদের কোনো ফি লাগে না”, “পাঁচ দিন সময় দিন”)। বাকি সবকিছু সাইট নিজেই লেখে, প্রতিটি ভাষায়।',
    'instructions.offeredForDescription':
      'পেমেন্টের এই উপায় কীসের জন্য দেওয়া হয়। ফাঁকা রাখলে, সবকিছুর জন্য: PayPal-এর দান বোতাম দানের জন্য, থাকার জন্য নয়।',
    'instructions.payeeDescription':
      'চেক কার নামে লিখতে হবে। ফাঁকা রাখলে, প্রধান কেন্দ্রের আইনি সত্তার আইনি নাম।',
    'instructions.purposeBookings': 'নিবন্ধন ও থাকা',
    'instructions.purposeDonations': 'দান',
    'instructions.purposeOrders': 'বিপণির অর্ডার',
    'instructions.qrDescription':
      'স্ক্যান করার একটি কোড, ব্যাংকের বা PayPal-এর অ্যাপ যেমন দেয়।',
    'instructions.recipientNameDescription':
      'ওই ঠিকানার জন্য পরিশোধকারীর ব্যাংক যে নাম দেখাবে, যাতে তিনি বুঝতে পারেন ঠিক জায়গায় পাঠাচ্ছেন।',
    'instructions.way': 'পেমেন্টের উপায়',
    'instructions.ways': 'পেমেন্টের উপায়গুলি',
    'instructions.whereDescription':
      'নগদ কোথায় নেওয়া হয়, একটি বাক্যে (“অফিসে, মঙ্গলবার থেকে রবিবার”)। ফাঁকা রাখলে, “এলে নগদে অর্থ দিন।”',
    'paymentReports.amountDescription':
      'সদস্য যা পাঠিয়েছেন বলে জানান, মুদ্রার ক্ষুদ্রতম এককে।',
    'paymentReports.checkDescription':
      'চেকটি, যিনি লিখেছেন তিনি যেভাবে বর্ণনা করেন: ব্যাংকের রাউটিং নম্বর, অ্যাকাউন্টের শেষ চারটি অঙ্ক, চেকে লেখা নম্বর ও তারিখ। কখনও পুরো অ্যাকাউন্ট নম্বর নয়।',
    'paymentReports.checkAccountLast4': 'অ্যাকাউন্টের শেষ চারটি অঙ্ক',
    'paymentReports.checkBank': 'ব্যাংক',
    'paymentReports.checkNumber': 'চেক নম্বর',
    'paymentReports.checkRouting': 'রাউটিং নম্বর',
    'paymentReports.checkWrittenOn': 'চেকে লেখা তারিখ',
    'paymentReports.close': 'বন্ধ করুন',
    'paymentReports.closeHeading': 'পাওয়া যায়নি',
    'paymentReports.closeReason': 'কারণ: কিছু আসেনি, নম্বরটি অন্য পেমেন্টের',
    'paymentReports.closed': 'বন্ধ করা হয়েছে।',
    'paymentReports.closedReasonDescription': 'কেউ কেন এটি বন্ধ করেছেন।',
    'paymentReports.collectionDescription':
      'সদস্যরা Zelle বা চেকে পাঠিয়েছেন বলে জানানো পেমেন্ট। জানানো মানে একটি দাবি, অর্থ কখনও নয়: ব্যাংকের যে সারিতে এর নম্বর আছে তা বরাদ্দ হলে, বা কেউ চেকটি পাওয়া গেছে বলে নথিভুক্ত করলে এটি নিষ্পন্ন হয়, আর কিছু না এলে বন্ধ হয়।',
    'paymentReports.detailsDescription':
      'অর্থ নথিভুক্ত হওয়ার সময়ের জন্য মডিউল যা রেখেছে: দান কীসের জন্য।',
    'paymentReports.docDescription': 'যে রেকর্ডের জন্য; দানের ক্ষেত্রে কোনোটি নয়।',
    'paymentReports.entryDescription': 'যে পেমেন্ট এন্ট্রি বা দানে এটি পরিণত হয়েছে।',
    'paymentReports.failed': 'এটি সম্পন্ন হয়নি।',
    'paymentReports.incomingPaymentDescription':
      'যেখানে মিলেছে, ব্যাংকের সেই সারি।',
    'paymentReports.labelDescription': 'এটি কীসের জন্য, মডিউল যেভাবে লেখে।',
    'paymentReports.methodCheck': 'চেক',
    'paymentReports.notFoundAtDescription':
      'জানানোর পর ডিপ্লয়মেন্ট যত কার্যদিবস দেয় (অন্যথা না বললে তিন), তার মধ্যে ব্যাংক ফিডে এই নম্বরের কিছুই দেখা না গেলে। রেকর্ডটি আবার বকেয়া হয় এবং সদস্যকে নম্বরটি মিলিয়ে দেখতে বলা হয়েছে; পরে কোনো সারি দেখা দিলেও তা এটি নিষ্পন্ন করে।',
    'paymentReports.payerNameDescription':
      'যে অ্যাকাউন্ট থেকে Zelle এসেছে তার নাম, সদস্য যেমন দিয়েছেন।',
    'paymentReports.plural': 'জানানো পেমেন্টগুলি',
    'paymentReports.receive': 'পাওয়া গেছে বলে নথিভুক্ত করুন',
    'paymentReports.receiveAmount': 'প্রাপ্ত পরিমাণ',
    'paymentReports.receiveHeading': 'পাওয়া গেছে',
    'paymentReports.receiveIntro':
      'যার জন্য পেমেন্ট, সেখানে এটি আপনার নামে নথিভুক্ত করে, যেন আপনি সেখানেই লিখেছেন। এক্সপোর্ট পড়া হলে ব্যাংকের সারি এর সঙ্গে যুক্ত হয়।',
    'paymentReports.received': 'নথিভুক্ত হয়েছে।',
    'paymentReports.referenceDescription':
      'Zelle লেনদেন নম্বর, বা চেকের নম্বর, সদস্য যেমন লিখেছেন।',
    'paymentReports.reportedAtDescription':
      'সদস্য কখন এটি জানিয়েছেন বা শেষবার সংশোধন করেছেন: চিহ্নিত হওয়ার আগের কার্যদিবস এখান থেকে গোনা হয়।',
    'paymentReports.restIsGiftDescription':
      'রেকর্ডে যা বকেয়া তার বেশি পাঠানো যেকোনো অর্থ দান হিসেবে নিতে সদস্য বলেছেন। দানে ভাগ করাটা ইনবক্সে নিশ্চিত করা এখনও আপনার কাজ।',
    'paymentReports.resolvedAtDescription':
      'কখন এটি নিষ্পন্ন, ফিরিয়ে নেওয়া বা বন্ধ হয়েছে।',
    'paymentReports.resolvedByDescription':
      'কে এটি নিষ্পন্ন বা বন্ধ করেছেন; নিয়মে হলে কেউ নয়।',
    'paymentReports.resolvedRuleDescription':
      'কেউ নিষ্পন্ন না করলে, যে নিয়মে এটি নিষ্পন্ন হয়েছে।',
    'paymentReports.singular': 'জানানো পেমেন্ট',
    'paymentReports.statusClosed': 'বন্ধ',
    'paymentReports.statusOpen': 'খোলা',
    'paymentReports.statusSettled': 'নিষ্পন্ন',
    'paymentReports.statusWithdrawn': 'ফিরিয়ে নেওয়া',
    'paymentReports.targetDescription': 'এটি কীসের জন্য, তার মডিউলের দেওয়া নাম।',
    'paymentReports.working': 'সংরক্ষণ করা হচ্ছে…',
    'payerPairings.collectionDescription':
      'ইনবক্স যেসব পরিশোধকারীকে চেনে: কোনো পরিশোধকারী কোন সদস্য বলে নিশ্চিত হয়েছে, অথবা কোনো পরিশোধকারী একজন মধ্যস্থ, যার পেমেন্ট সবসময় কেউ নিজে বরাদ্দ করেন।',
    'payerPairings.identityDescription':
      'পরিশোধকারী এক বানানে, উৎস যেভাবে চেনে, যেমন “zelle:jane q public”।',
    'payerPairings.intermediaryDescription':
      'তহবিলের পৃষ্ঠপোষক, দান প্ল্যাটফর্ম, সমপরিমাণ দানের কর্মসূচি: এর পেমেন্ট কখনও নিজে থেকে কোনো সদস্যের সঙ্গে মেলানো হয় না।',
    'payerPairings.intermediaryUnpaired':
      'মধ্যস্থ অনেকের হয়ে পেমেন্ট করেন, তাই কারও সঙ্গে জোড়া হন না।',
    'payerPairings.memberOrIntermediary':
      'সদস্যের নাম দিন, অথবা পেমেন্টকারীকে মধ্যস্থ হিসেবে চিহ্নিত করুন।',
    'payerPairings.labelDescription': 'উৎস যেভাবে লিখেছে, সেভাবে পরিশোধকারী।',
    'payerPairings.plural': 'পরিশোধকারীর মিলগুলি',
    'payerPairings.singular': 'পরিশোধকারীর মিল',
    stripeCustomerDescription:
      'এই অ্যাকাউন্টের জন্য Stripe-এর Customer আইডি, কোনো মডিউলের প্রথম প্রয়োজন হলে তৈরি হয়। এটি কার্ডের তথ্য নয়; কখনও হাতে সম্পাদনা করা হয় না।',
    'entries.amountDescription': 'মুদ্রার সবচেয়ে ছোট এককে।',
    'entries.checkNeedsNumber': 'চেকের নম্বর দিতে হবে।',
    'entries.description':
      'প্রতিটি পেমেন্টের জন্য একটি সারি, যে-ই তা লিখে রাখুন। পরিশোধিত অঙ্ক এগুলির যোগফল।',
    'methods.bank-transfer': 'ব্যাংক ট্রান্সফার (ACH, wire)',
    'methods.card': 'কার্ড',
    'methods.cash': 'নগদ',
    'methods.check': 'চেক',
    'methods.other': 'অন্যান্য',
    'methods.paypal': 'PayPal',
    'methods.zelle': 'Zelle',
    'entries.payment': 'পেমেন্ট',
    'entries.payments': 'পেমেন্ট',
    'entries.processorMethodDescription':
      'প্রসেসর পেমেন্টের মাধ্যমটিকে কী নামে ডাকে (link, us_bank_account); প্রসেসরের নিজস্ব রেকর্ড রেফারেন্স দিয়ে খুঁজে পাওয়া যায়।',
    'entries.receivedAtDescription': 'টাকা কখন পাওয়া গেছে; খালি রাখলে এখনকার সময়।',
    'entries.referenceDescription':
      'চেকের নম্বর (আবশ্যক), পরিশোধকারী যে নিশ্চিতকরণ দেখাতে পারেন, প্রসেসরের id।',
    'entries.sources.inbox': 'ইনবক্স থেকে বরাদ্দ',
    'entries.sources.processor': 'প্রসেসরের লেখা',
    'entries.sources.staff': 'কর্মীদের লেখা',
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

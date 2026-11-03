import type { PluginDefaultTranslationsObject } from '../types'

// shortcut: no `Language` and not in the map, since Payload's panel has no
// Hindi; it joins `../index.ts` when Payload's languages do.
/** The subscription module's panel strings in Hindi, key for key with `en.ts`. */
export const hiTranslations: PluginDefaultTranslationsObject = {
  subscription: {
    group: 'न्यूज़लेटर',
    'issues.collectionDescription':
      'क्या भेजा गया, किसे और कब। तब बनता है जब कोई दस्तावेज़ पहली बार प्रकाशित होता है, जब स्टाफ़ उसे फिर से भेजता है, या किसी डाइजेस्ट से; कभी हाथ से नहीं।',
    'issues.contentDescription':
      'हर भाषा में संदेश, जैसा भेजा गया। काम शुरू होने पर लिया जाता है; बाद में स्रोत में बदलाव से यहाँ कुछ नहीं बदलता।',
    'issues.createdByDescription': 'इसे किसने प्रकाशित किया या भेजा।',
    'issues.failedCountDescription':
      'वे प्राप्तकर्ता जिन्हें प्रदाता ने सीधे अस्वीकार किया।',
    'issues.itemsDescription': 'वे दस्तावेज़ जो डाइजेस्ट ने इकट्ठा किए।',
    'issues.kindDigest': 'डाइजेस्ट',
    'issues.kindPublish': 'पहला प्रकाशन',
    'issues.kindResend': 'फिर से भेजा गया',
    'issues.lastErrorDescription':
      'पिछली कोशिश क्यों रुकी। सफलतापूर्वक फिर शुरू होने के बाद भी रखा जाता है।',
    'issues.lastRecipientIdDescription':
      'आख़िरी प्राप्तकर्ता की आईडी जिसे भेजने की कोशिश हुई। इसे हटाने से अंक शुरू से फिर चलता है और सबको फिर से मेल जाता है।',
    'issues.reasonDescription': 'इसे फिर से क्यों भेजा गया, जैसा स्टाफ़ सदस्य ने बताया।',
    'issues.recipientCountDescription':
      'भेजना शुरू होते समय गिने गए: अंक बनने के समय सब्सक्राइब किए हुए लोग, उनके सिवा जिन्हें मेल नहीं भेजा जा सकता।',
    'issues.sendAtDescription':
      'काम कब शुरू हो सकता है। तब तक अंक को दस्तावेज़ से रद्द किया जा सकता है।',
    'issues.sentAtDescription': 'भेजना कब पूरा हुआ।',
    'issues.sentCountDescription': 'अब तक जितने प्राप्तकर्ताओं को भेजने की कोशिश हुई।',
    'issues.sourceDescription': 'वह दस्तावेज़ जिसकी यह अंक एक प्रति है।',
    'issues.statusDescription':
      'भेजने वाला काम सेट करता है। `sending` पर अटका अंक बताता है कि काम रुक गया; अगली बार यह कर्सर से आगे चलता है।',
    'issues.statusFailed': 'विफल',
    'issues.statusScheduled': 'तय समय पर',
    'issues.statusSending': 'भेजा जा रहा है',
    'issues.statusSent': 'भेजा गया',
    'issues.tagsDescription':
      'किनके सब्सक्राइबरों को यह मिला: जिनकी इनमें से किसी की भी पुष्ट सदस्यता है, रोके गए लोगों को छोड़कर।',
    'issues.titleDescription': 'अंक बनते समय, साइट की डिफ़ॉल्ट भाषा में विषय।',
    'status.cancel': 'रद्द करें',
    'status.cancelled': 'रद्द किया गया। कुछ नहीं भेजा जाएगा।',
    'status.counting': 'भेजा जा रहा है: प्राप्तकर्ता गिने जा रहे हैं…',
    'status.couldNotCancel': 'रद्द नहीं हो सका।',
    'status.couldNotLookUp': 'प्राप्तकर्ता नहीं देखे जा सके।',
    'status.couldNotResume': 'फिर से शुरू नहीं हो सका।',
    'status.couldNotSendAgain': 'इसे फिर से नहीं भेजा जा सका।',
    'status.failedAfter': '{{recipients}} में से {{sent}} के बाद विफल',
    'status.heading': 'न्यूज़लेटर',
    'status.keepAsIs': 'जैसा है रहने दें',
    'status.loading': 'लोड हो रहा है…',
    'status.mailsAt': '{{when}} को मेल होगा{{again}}।',
    'status.mailsNever': 'इसे प्रकाशित करने पर किसी को मेल नहीं जाता।',
    'status.mailsOnce':
      'पहली बार प्रकाशित होने पर, इसके टैग के सब्सक्राइबरों को एक बार मेल होता है।',
    'status.nobodySubscribed': 'अभी इसके टैग में कोई सब्सक्राइब नहीं है।',
    'status.nothingSent': 'कुछ नहीं भेजा गया।',
    'status.reasonPlaceholder': 'इसे फिर से क्यों भेजा जा रहा है (दर्ज होता है)',
    'status.resume': 'फिर से शुरू करें',
    'status.resumed':
      'फिर से शुरू हुआ। यह उन्हें भेजा जाएगा जिन तक यह अभी नहीं पहुँचा था।',
    'status.scheduled':
      'तय हो गया। पहले रद्द न किया गया तो यह {{when}} को मेल होगा।',
    'status.sendAgain': 'फिर से भेजें',
    'status.sendAgainAsk': 'फिर से भेजें…',
    'status.sendAgainTo':
      '{{count}} सब्सक्राइबरों को फिर से भेजें? रद्द करने की अवधि के बाद मेल होगा।',
    'status.sendAgainToUpTo':
      'अधिकतम {{count}} सब्सक्राइबरों को फिर से भेजें? रद्द करने की अवधि के बाद मेल होगा।',
    'status.sendAgainToOne':
      '1 सब्सक्राइबर को फिर से भेजें? रद्द करने की अवधि के बाद मेल होगा।',
    'status.sending': 'भेजा जा रहा है: {{recipients}} में से {{sent}}',
    'status.sent': '{{when}} को {{recipients}} में से {{sent}} को भेजा गया',
    'status.sentAgain': ' (फिर से भेजा गया)',
    'status.sentAgainReason': ' — फिर से भेजा गया: {{reason}}',
    'sources.firstPublishedAtDescription':
      'यह पहली बार कब प्रकाशित हुआ। भेजना एक बार, तभी होता है।',
    'sources.sendOnPublish': 'पहले प्रकाशन पर सब्सक्राइबरों को मेल करें',
    'sources.sendOnPublishDescription':
      'पहली बार प्रकाशित होने पर, इस दस्तावेज़ के टैग के सब्सक्राइबरों को एक बार भेजा जाता है। बाद के बदलाव पेज बदलते हैं, किसी इनबॉक्स में कुछ नहीं।',
    'sources.visibilityBoth': 'साइट पर और ईमेल से',
    'sources.visibilityDescription':
      '“केवल ईमेल से” इसे एक घोषणा बना देता है: यह प्रकाशन पर मेल होता है और साइट पर इसका कोई पेज नहीं होता।',
    'sources.visibilityEmail': 'केवल ईमेल से',
    'sources.visibilityWeb': 'केवल साइट पर',
    'suppressions.collectionDescription':
      'मेल न भेजने की सूची। जान-बूझकर खाता हटने के बाद भी बनी रहती है। यहाँ से पंक्ति हटाने पर भेजना फिर से चालू हो जाता है।',
    'suppressions.emailDescription':
      'लिखने वाला कोड इसे छोटे अक्षरों में बदलता है, ताकि एक ही पता बड़े-छोटे अक्षरों के कारण दो बार न रोका जाए और खोज किसी मौजूदा रोक को न चूके।',
    'suppressions.noteDescription':
      'स्टाफ़ के लिए वैकल्पिक संदर्भ। तथ्यात्मक रखें: यह व्यक्तिगत डेटा है और डेटा एक्सेस अनुरोध पर बताया जा सकता है।',
    'suppressions.reasonBounced': 'हार्ड बाउंस',
    'suppressions.reasonComplained': 'स्पैम की शिकायत',
    'suppressions.reasonDescription':
      'व्यवहार इसी से तय होता है: केवल `unsubscribed` को व्यक्ति फिर से सदस्यता लेकर बदल सकता है। बाकी सब भेजना पूरी तरह रोकते हैं।',
    'suppressions.reasonErased': 'अनुरोध पर मिटाया गया',
    'suppressions.reasonManual': 'स्टाफ़ ने जोड़ा',
    'suppressions.reasonUnsubscribed': 'सदस्यता छोड़ी',
    'tags.description':
      'साइन-अप फ़ॉर्म पर चेकबॉक्स के साथ दिखाया जाता है। बताएँ कि व्यक्ति क्या पाने के लिए सहमत हो रहा है, और लगभग कितनी बार। मशीन से अनुवादित नहीं: व्यक्ति इसी पर सहमति देता है।',
    'tags.frequencyDaily': 'दैनिक डाइजेस्ट',
    'tags.frequencyDescription':
      'डाइजेस्ट पिछले अंक के बाद से इस टैग में प्रकाशित सामग्री को एक संदेश में इकट्ठा करता है।',
    'tags.frequencyImmediate': 'तुरंत, हर दस्तावेज़ प्रकाशित होते ही',
    'tags.frequencyWeekly': 'साप्ताहिक डाइजेस्ट',
    'tags.groupDescription':
      'लोग टैग को सब्सक्राइब करते हैं। सब्सक्राइब किए जा सकने वाले टैग का दस्तावेज़ पहली बार प्रकाशित होने पर अपने सब्सक्राइबरों को मेल होता है।',
    'tags.subscribableDescription':
      'साइन-अप फ़ॉर्म और प्राथमिकता केंद्र में दिखाया जाता है। मेलिंग बंद करने के लिए अनटिक करें: मौजूदा सहमति रिकॉर्ड बने रहते हैं और आगे कुछ नहीं भेजा जाता।',
    'subscribers.accountDescription':
      'वह खाता जिसका सदस्य खाते के पेज से यह पंक्ति सँभालता है। वैकल्पिक: ज़्यादातर सब्सक्राइबरों का कोई खाता नहीं होता। जुड़ा या उसी पते वाला स्मारक खाता या प्रतिबंधित खाता इसकी मेल रोक देता है।',
    'subscribers.collectionDescription':
      'किसे मेल भेजा जाता है, हर पते की एक पंक्ति। सदस्यता लेने से यहाँ एक पंक्ति बनती है, खाता कभी नहीं; जब सदस्य खाते के पेज से अपनी मेलिंग सँभालता है, तब पंक्ति खाते से जुड़ जाती है।',
    'subscribers.emailDescription':
      'मेलिंग कहाँ जाती है। छोटे अक्षरों में रखा जाता है, ताकि एक पते की एक ही पंक्ति हो।',
    'subscribers.preferredLocaleDescription':
      'मेलिंग की भाषा: जिसमें व्यक्ति ने सदस्यता ली या पुष्टि की। खाली हो तो जुड़े खाते की भाषा।',
    'subscribers.sourceDescription':
      'अनुरोध कहाँ से आया: फ़ुटर फ़ॉर्म, खाते का पेज, स्टाफ़ इम्पोर्ट। सहमति रिकॉर्ड का हिस्सा।',
    'subscribers.statusDescription':
      'केवल `subscribed` को मेल भेजा जा सकता है। `pending` ने पुष्टि नहीं की है और उसे पुष्टि के अनुरोध के अलावा कुछ नहीं मिलता।',
    'subscribers.statusPending': 'पुष्टि लंबित',
    'subscribers.statusSubscribed': 'सदस्यता ली',
    'subscribers.statusUnsubscribed': 'सदस्यता छोड़ी',
    'subscribers.subscription': 'सदस्यता',
    'subscribers.subscriptions': 'सदस्यताएँ',
    'subscribers.subscriptionsDescription':
      'वे मेलिंग सूचियाँ जो इस व्यक्ति ने माँगी हैं। सहमति हर टैग की अलग होती है और उसके अपने समय-चिह्न होते हैं।',
  },
}

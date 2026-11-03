import type { PluginDefaultTranslationsObject } from '../types'

// shortcut: no `Language` and not in the map, since Payload's panel has no
// Hindi; it joins `../index.ts` when Payload's languages do.
/** The donation module's panel strings in Hindi, key for key with `en.ts`. */
export const hiTranslations: PluginDefaultTranslationsObject = {
  donation: {
    group: 'दान',
    donor: 'दाता',
    'currencies.cad': 'CAD',
    'currencies.eur': 'EUR',
    'currencies.gbp': 'GBP',
    'currencies.usd': 'USD',
    'donations.amountDescription':
      'मुद्रा की सबसे छोटी इकाई में: EUR के लिए सेंट, यानी €25.00 को 2500 लिखें। यह प्रोसेसर का अपना तरीका है, ताकि कार्ड से आए दान की पंक्ति उसकी राशि वैसे ही ले और कोई कुल योग यूरो में न जोड़ा जाए।',
    'donations.collectionDescription':
      'हर दान की एक पंक्ति, कभी जोड़ा हुआ कुल योग नहीं। कार्ड से आया दान प्रोसेसर से आता है; बाकी हर दान — चेक, नकद, ट्रांसफ़र — स्टाफ़ यहाँ एक-एक करके दर्ज करता है।',
    'donations.coveredFeeDescription':
      'राशि में से वह हिस्सा जो दाता ने प्रोसेसर का शुल्क चुकाने के लिए जोड़ा, उसी इकाई में। यह दान और उसकी रसीद का हिस्सा है; केवल रिपोर्ट के लिए अलग रखा जाता है।',
    'donations.currencyDescription':
      'ISO 4217, छोटे अक्षरों में, जैसा प्रोसेसर लिखता है।',
    'donations.donatedAtDescription':
      'दान देने की तारीख, दर्ज करने की नहीं। वार्षिक पत्र इसी तारीख से गिनता है।',
    'donations.donorDescription':
      'वह खाता जिससे दान जुड़ा है, यदि दाता का खाता हो। अतिथि बिना खाते के दान करता है; दोनों स्थितियों में ईमेल और नाम ही रिकॉर्ड हैं।',
    'donations.emailDescription':
      'जहाँ दाता की रसीदें भेजी जाती हैं। खाता चुनने पर और इसे खाली छोड़ने पर खाते से लिया जाता है।',
    'donations.enteredByDescription':
      'साइन इन किए स्टाफ़ सदस्य से भरा जाता है। प्रोसेसर द्वारा दर्ज दान के लिए खाली।',
    'donations.externalReferenceDescription':
      'जो भी उपलब्ध हो: प्रोसेसर की भुगतान आईडी, चेक नंबर, ट्रांसफ़र की पुष्टि।',
    'donations.methodDescription':
      'प्लेटफ़ॉर्म की भुगतान तरीकों की एक ही सूची से, ताकि बैंक एक्सपोर्ट से पढ़ा गया दान हाथ से लिखे दान से मेल खाए। तरीका वह साधन है जिससे भुगतान हुआ, प्रोसेसर कभी नहीं: प्रोसेसर द्वारा लिया गया दान उसी रूप में दर्ज होता है जिससे भुगतान हुआ — कार्ड या उस पर चलने वाला वॉलेट, बैंक डेबिट, PayPal या अन्य — और उसका संदर्भ प्रोसेसर की आईडी होता है। बाकी हर दान यहाँ कोई व्यक्ति दर्ज करता है।',
    'donations.processorMethodDescription':
      'प्रोसेसर द्वारा लिए गए दान के लिए, प्रोसेसर उस साधन को क्या कहता है (link, us_bank_account, cashapp); उसका अपना रिकॉर्ड संदर्भ से मिलता है।',
    'donations.processorReferenceDescription':
      'जिस भुगतान को यह दान दर्ज करता है, उसकी प्रोसेसर वाली आईडी, जो प्रोसेसर के भुगतान लेने पर भरी जाती है। हर भुगतान का एक ही दान, इसलिए प्रोसेसर की दो बार भेजी गई सूचना कुछ भी दो बार दर्ज नहीं करती।',
    'donations.givenWithDescription':
      'जब दान किसी दूसरे भुगतान के साथ आया हो, तो वह किसके साथ दिया गया: एक पंजीकरण या एक प्रवास, जिसका मूल्य इसमें शामिल नहीं है।',
    'donations.givenWithValueDescription':
      'उसका अनुमानित मूल्य, जैसा उसका मॉड्यूल आँकता है (प्रवास के प्रकार में एक रात का मूल्य), मुद्रा की सबसे छोटी इकाई में। रसीद में इसका उल्लेख होता है।',
    'donations.noteDescription': 'केवल स्टाफ़ के लिए; दाता को कभी नहीं दिखाया जाता।',
    'donations.nameDescription':
      'दाता का नाम, जिससे रसीदें उन्हें संबोधित करती हैं। खाता चुनने पर और इसे खाली छोड़ने पर खाते से लिया जाता है।',
    'donations.preferredLocaleDescription':
      'वह भाषा जिसमें दाता ने दान दिया, जिसमें उन्हें मेल भेजा जाता है जब उनका खाता कोई भाषा नहीं बताता।',
    'donations.publicIdDescription':
      'वह संदर्भ जिससे दान सिस्टम के बाहर जाना जाता है, पंक्ति बनने पर एक बार निकाला जाता है। अपने आप में अद्वितीय नहीं, और कभी संपादित नहीं होता।',
    'donations.receiptSentDescription':
      'क्या इस दान की रसीद का ईमेल भेजा जा चुका है। प्रोसेसर द्वारा दर्ज दान के लिए सेट होता है; हाथ से दर्ज दान तब तक बिना भेजे रहता है जब तक स्टाफ़ रसीद न भेजे, ताकि वर्षों का इतिहास दर्ज करने पर किसी को रसीद न जाए।',
    'donations.refundedAmountDescription':
      'राशि में से वह हिस्सा जो दाता को वापस गया, उसी इकाई में। पूरे भुगतान की धनवापसी होने पर, या केवल इसी दान के लिए हुए भुगतान के किसी हिस्से की धनवापसी होने पर, प्रोसेसर इसे भरता है; किसी और स्थिति में, जैसे आंशिक रूप से लौटा चेक, इसे यहाँ दर्ज करें। रसीद और वार्षिक पत्र राशि में से इसे घटाकर गिनते हैं।',
    'donations.statusCompleted': 'पूरा हुआ',
    'donations.statusDescription':
      'हाथ से दर्ज दान अपने आप पूरा माना जाता है; धनवापसी, विवाद या विफलता की सूचना प्रोसेसर देता है। विवादित दान वह है जिसे दाता के बैंक ने वापस ले लिया है: उसकी कोई रसीद नहीं होती और वह किसी पत्र में नहीं आता।',
    'donations.statusDisputed': 'विवादित',
    'donations.statusFailed': 'विफल',
    'donations.statusRefunded': 'धनवापसी हुई',
    'donations.timeZoneDescription':
      'दान कहाँ दिया गया, समय क्षेत्र के रूप में (Europe/Madrid): रसीद और वार्षिक पत्र वहाँ के दिन के अनुसार तारीख लिखते हैं। ऑनलाइन दान पर दाता का अपना; खाली छोड़ने पर, व्यक्तिगत रूप से लिए गए या यहाँ दर्ज दान के लिए केंद्र का।',
    'giving.linkHttps': 'लिंक https:// से शुरू होता है।',
    'giving.platformNeedsLink': 'दान मंच के लिए उसका लिंक ज़रूरी है।',
    'giving.contactDescription': 'किससे पूछें: एक ईमेल पता या फ़ोन।',
    'giving.introductionDescription':
      'दान पेज के ऊपर संस्था के अपने कुछ शब्द, हर भाषा में। उस पर यही एकमात्र मुक्त पाठ है: बाकी सब साइट खुद लिखती है।',
    'giving.kindBequest': 'वसीयत में दान',
    'giving.kindEmployerMatching': 'नियोक्ता द्वारा समतुल्य दान',
    'giving.kindGivingPlatform': 'दान मंच (PayPal Giving Fund)',
    'giving.kindSecurities': 'शेयर और प्रतिभूतियाँ',
    'giving.linkLocationDescription': 'वह केंद्र जिसके दान इस लिंक पर जाते हैं।',
    'giving.nameDescription':
      'मंच का नाम: जहाँ संस्था समतुल्य दान के लिए सूचीबद्ध है (Benevity), या दान मंच (खाली छोड़ने पर, PayPal Giving Fund)।',
    'giving.noteDescription': 'आपकी अपनी एक छोटी टिप्पणी, हर भाषा में।',
    'giving.paypalByLocationDescription':
      'जहाँ किसी केंद्र का अपना PayPal बटन है, उस केंद्र का दान वहीं भेजा जाता है; बाकी हर दान ऊपर की PayPal पंक्ति पर।',
    'giving.paypalLink': 'PayPal लिंक',
    'giving.processingFee': 'प्रोसेसिंग शुल्क जो दाता चुका सकता है',
    'giving.processingFeeDescription':
      'दान पेज कार्ड या बैंक खाते से दान देने वाले को एक बिना टिक किया बॉक्स दिखाता है, जिससे वह प्रोसेसर का शुल्क जोड़ सके और उसका पूरा दान पहुँचे। जो वह जोड़ता है, वह उसके दान और उसकी रसीद का हिस्सा है। अपनी कार्ड दरें वैसे ही दर्ज करें जैसे प्रोसेसर के डैशबोर्ड पर दिखती हैं: मिल जाने पर गैर-लाभकारी दर।',
    'giving.processingFeeFixed': 'हर शुल्क पर तय राशि',
    'giving.processingFeeFixedDescription':
      'मुद्रा की सबसे छोटी इकाई में: £0.30 के लिए 30।',
    'giving.processingFeeOffered': 'दाताओं को शुल्क चुकाने का विकल्प दें',
    'giving.processingFeePercent': 'हर शुल्क का प्रतिशत',
    'giving.processingFeePercentDescription': '2.9% के लिए 2.9।',
    'giving.processingFeeRecurringPercent': 'मासिक दान पर अतिरिक्त प्रतिशत',
    'giving.processingFeeRecurringPercentDescription':
      'आवर्ती शुल्क पर प्रोसेसर जो अतिरिक्त लेता है: Stripe Billing का 0.7%।',
    'giving.paypalLinks': 'केंद्र के अनुसार PayPal लिंक',
    'giving.way': 'दान का तरीका',
    'giving.ways': 'दान के अन्य तरीके',
    'giving.waysDescription':
      'दान के वे तरीके जो भुगतान के तरीके नहीं हैं। दान पेज पर ऊपर के उन भुगतान तरीकों के बाद दिखते हैं जो दान के लिए उपलब्ध हैं।',
    'location.description':
      'यह दान किस केंद्र के लिए है: इसकी आय उस केंद्र की है, और इसकी रसीद पर उस केंद्र की कानूनी इकाई छपती है। खाली छोड़ने पर, मुख्य केंद्र।',
    'receipt.byDonorAdvisedFund': 'दाता-परामर्शित कोष',
    'receipt.byGivingPlatform': 'दान मंच (PayPal Giving Fund)',
    'receipt.byOrganization': 'संस्था',
    'receipt.entityDescription':
      'हमारी कौन-सी कानूनी इकाई इस दान की रसीद देती है। खाली छोड़ने पर, दान के केंद्र की कानूनी इकाई। वही दर्ज करें जो लेखा बही में है: एक इकाई के नाम का चेक, जो किसी दूसरे केंद्र के काम के लिए हो, बही के अनुसार किसी की भी रसीद पर जा सकता है।',
    'receipt.nameDescription':
      'मंच या कोष का नाम, जैसा दाता उसे जानता है। दाता इसे दान के साथ पढ़ता है।',
    'receipt.receiptedByDescription':
      'दाता को कर रसीद कौन देता है। दान मंच या दाता-परामर्शित कोष से हम तक पहुँचे दान की रसीद वही देते हैं: दाता को यहाँ धन्यवाद दिया जाता है, हमसे रसीद नहीं मिलती, और यह हमारे वार्षिक पत्र की पंक्ति नहीं होता।',
    'recurringDonations.amountDescription':
      'हर शुल्क पर, मुद्रा की सबसे छोटी इकाई में, दान की राशि की तरह।',
    'recurringDonations.collectionDescription':
      'आवर्ती दान के बारे में प्रोसेसर जो जानता है: उसकी स्थिति और उसकी आईडी, जिन्हें केवल प्रोसेसर लिखता है। हर शुल्क दान की एक पंक्ति है।',
    'recurringDonations.coveredFeeDescription':
      'हर शुल्क की राशि में से वह हिस्सा जो दाता ने प्रोसेसर का शुल्क चुकाने के लिए जोड़ा।',
    'recurringDonations.donorDescription':
      'नियमित रूप से दान देने वाला खाता, यदि दाता का खाता हो।',
    'recurringDonations.intervalMonthly': 'मासिक',
    'recurringDonations.intervalYearly': 'वार्षिक',
    'recurringDonations.processorDescription':
      'सदस्यता किस प्रोसेसर के पास है। यह एक फ़ील्ड है, ताकि दूसरा प्रोसेसर बस एक और विकल्प हो।',
    'recurringDonations.processorStripe': 'Stripe',
    'recurringDonations.statusActive': 'सक्रिय',
    'recurringDonations.statusCanceled': 'रद्द',
    'recurringDonations.statusDescription':
      'जैसा प्रोसेसर बताता है, उसके अपने शब्दों में।',
    'recurringDonations.statusIncomplete': 'अपूर्ण',
    'recurringDonations.statusIncompleteExpired': 'अपूर्ण (समाप्त)',
    'recurringDonations.statusPastDue': 'भुगतान बकाया',
    'recurringDonations.statusPaused': 'रुका हुआ',
    'recurringDonations.statusTrialing': 'परीक्षण में',
    'recurringDonations.statusUnpaid': 'अदत्त',
    'recurringDonations.processorReferenceDescription':
      'प्रोसेसर की अपनी सदस्यता आईडी।',
    'recurringDonations.timeZoneDescription':
      'वह समय क्षेत्र जहाँ से दाता ने दान दिया; हर शुल्क की रसीद पर तारीख इसी के अनुसार होती है।',
  },
}

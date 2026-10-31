import type { PluginDefaultTranslationsObject } from '../types'

// shortcut: no `Language` and not in the map, since Payload's panel has no
// Hindi; it joins `../index.ts` when Payload's languages do.
/** The payment module's panel strings in Hindi, key for key with `en.ts`. */
export const hiTranslations: PluginDefaultTranslationsObject = {
  payment: {
    group: 'भुगतान',
    'bankFeed.account': '{{institution}} ••{{last4}}',
    'bankFeed.cancelled': 'कुछ भी लिंक नहीं किया गया।',
    'bankFeed.fetchFailed':
      '{{account}}: पिछली कोशिश में, {{when}} को, Stripe इसे बैंक से नहीं ला सका। इनबॉक्स वही दिखाता है जो Stripe के पास पहले था।',
    'bankFeed.fetchedAt': 'पिछली बार बैंक से {{when}} को लाया गया।',
    'bankFeed.intro':
      'संस्था के अपने खाते, जो हर घंटे Stripe के ज़रिए इनबॉक्स में पढ़े जाते हैं, लंबित भुगतानों सहित। बैंक का लॉगिन Stripe की विंडो में, बैंक के पेज पर दिया जाता है; साइट उसे कभी नहीं देखती।',
    'bankFeed.link': 'बैंक खाता लिंक करें',
    'bankFeed.linked': 'लिंक हो गया। इसके भुगतान कुछ ही मिनटों में आ जाएँगे।',
    'bankFeed.linking': 'Stripe खुल रहा है…',
    'bankFeed.loadFailed': 'बैंक फ़ीड पढ़ी नहीं जा सकी।',
    'bankFeed.menu': 'बैंक फ़ीड',
    'bankFeed.mayNotLink':
      'खाता लिंक करना उसी का काम है जो तय करता है कि संस्था का पैसा कहाँ जाए।',
    'bankFeed.none':
      'कोई खाता लिंक नहीं है: भुगतान तभी आते हैं जब बैंक एक्सपोर्ट पढ़ा जाए।',
    'bankFeed.noneNotice':
      'बैंक फ़ीड कोई खाता नहीं पढ़ रही। सूची के मेनू में बैंक फ़ीड से संस्था का खाता लिंक करें; तब तक बैंक का एक्सपोर्ट पढ़ें।',
    'bankFeed.notRead':
      '{{account}} अब पढ़ा नहीं जाता: बैंक की सहमति समाप्त हो गई या लिंक कट गया। सूची के मेनू में बैंक फ़ीड से इसे फिर से लिंक करें।',
    'bankFeed.read': 'अभी पढ़ें',
    'bankFeed.readQueued': 'पढ़ना शुरू हो रहा है; सूची एक मिनट में भर जाएगी।',
    'bankFeed.reading': 'पूछा जा रहा है…',
    'bankFeed.statusActive': 'पढ़ा जा रहा',
    'bankFeed.statusDisconnected': 'डिस्कनेक्ट',
    'bankFeed.statusInactive': 'नहीं पढ़ा जा रहा',
    'incomingPayments.allocationAttached': 'जोड़ा गया',
    'incomingPayments.allocationCreated': 'बनाया गया',
    'incomingPayments.allocationSettled': 'निपटाया गया',
    'incomingPayments.allocationsDescription':
      'किसी व्यक्ति ने पुष्टि की कि यह भुगतान किसके लिए था।',
    'incomingPayments.amountDescription': 'मुद्रा की सबसे छोटी इकाई में।',
    'incomingPayments.collectionDescription':
      'बैंक एक्सपोर्ट या प्रोसेसर की रिपोर्ट से पढ़े गए भुगतान, हर एक किसी व्यक्ति द्वारा उस दान, पंजीकरण या ऑर्डर को आवंटित जिसके लिए वह था; और प्रोसेसर द्वारा की गई धनवापसी जिसे किसी व्यक्ति को देखना है, हर एक निपटाए जाने पर अलग रखी गई।',
    'incomingPayments.feeDescription': 'स्रोत ने कितना रखा, जहाँ वह बताता है।',
    'incomingPayments.identityDescription':
      'भुगतानकर्ता एक ही वर्तनी में, जैसा स्रोत उसे जानता है; पुष्टि किया गया मिलान इसी से याद रखा जाता है।',
    'incomingPayments.ignoredReasonDescription':
      'कुछ आवंटित क्यों नहीं हुआ: संस्था के अपने खातों के बीच ट्रांसफ़र, ऐसा अनुदान जिसका कोई दाता नहीं; धनवापसी के लिए, उस पर क्या किया गया।',
    'incomingPayments.kindDescription':
      'आया हुआ भुगतान, या प्रोसेसर के ज़रिए वापस गई धनवापसी।',
    'incomingPayments.kindPayment': 'आया भुगतान',
    'incomingPayments.kindRefund': 'गई धनवापसी',
    'incomingPayments.memoDescription':
      'भुगतानकर्ता ने क्या लिखा, जहाँ स्रोत उसे देता है।',
    'incomingPayments.plural': 'आए भुगतान',
    'incomingPayments.rawDescription': 'पंक्ति वैसी ही जैसी स्रोत ने दी।',
    'incomingPayments.referenceDescription': 'भुगतान का संदर्भ, जहाँ स्रोत देता है।',
    'incomingPayments.reversesDescription':
      'वे रिकॉर्ड जिनके लिए धनवापसी वाला भुगतान किया गया था, और हर एक में उसका कितना हिस्सा है।',
    'incomingPayments.singular': 'आया भुगतान',
    'incomingPayments.sourceKeyDescription':
      'स्रोत को फिर से पढ़ने पर इससे पता चलता है कि यह वही भुगतान है।',
    'incomingPayments.statusAllocated': 'आवंटित',
    'incomingPayments.statusIgnored': 'अनदेखा',
    'incomingPayments.statusSuggested': 'सुझाया गया',
    'incomingPayments.statusUnmatched': 'मेल नहीं हुआ',
    'incomingPayments.ruleDescription':
      'किसी व्यक्ति के बिना आवंटित: यह नियम जिसने किया। सदस्य ने इस भुगतान की संख्या बताई थी और किसी और ने इस पर दावा नहीं किया।',
    'incomingPayments.ruleReportedReference': 'सदस्य द्वारा बताई गई संख्या',
    'inbox.allocate': 'आवंटन की पुष्टि करें',
    'inbox.allocated': 'आवंटित हो गया।',
    'inbox.allocating': 'पुष्टि हो रही है…',
    'inbox.allocateHeading': 'यह भुगतान किसके लिए था',
    'inbox.amount': 'राशि',
    'inbox.backToPayer': 'भुगतानकर्ता पर वापस, जैसा इनबॉक्स ने पढ़ा',
    'inbox.candidateAttach': 'पहले से दर्ज',
    'inbox.candidateReference': 'सदस्य ने यह संख्या बताई',
    'inbox.candidateReported': 'एक सदस्य ने ऐसा भुगतान बताया',
    'inbox.chooseMember': 'सदस्य चुनें',
    'inbox.chooseOtherMember': 'कोई दूसरा सदस्य चुनें',
    'inbox.chosenMember': '{{member}} के लिए सुझाया गया, जिन्हें आपने चुना।',
    'inbox.exportFile': 'एक्सपोर्ट, जैसा बैंक देता है (CSV)',
    'inbox.exportIntro':
      'हर भुगतान एक बार दर्ज होता है, एक्सपोर्ट कितनी भी बार पढ़ा जाए; स्टेटमेंट की बाकी पंक्तियाँ गिनकर छोड़ दी जाती हैं।',
    'inbox.failed': 'यह नहीं हो सका।',
    'inbox.ignoredBecause': 'अलग रखा गया: {{reason}}',
    'inbox.nothingOffered':
      'इस भुगतान के लिए कोई सुझाव नहीं है। जिस सदस्य से यह आया उसे चुनें, या इसे अलग रखें।',
    'inbox.owing': '{{amount}} बकाया',
    'inbox.partsAddUp': '{{total}} में से {{allocated}} आवंटित',
    'inbox.restIsGift': 'सदस्य ने कहा कि बाकी राशि दान है',
    'inbox.payerByEmail': 'भुगतानकर्ता का ईमेल {{member}} का है।',
    'inbox.payerByPairing': 'भुगतानकर्ता को {{member}} के रूप में याद रखा गया है।',
    'inbox.payerIntermediary':
      'भुगतानकर्ता दूसरों की ओर से भुगतान करता है: वह सदस्य चुनें जिसके लिए यह भुगतान है।',
    'inbox.payerUnknown': 'इनबॉक्स नहीं जानता कि भुगतानकर्ता कौन है।',
    'inbox.profile': 'बैंक',
    'inbox.read': 'एक्सपोर्ट पढ़ें',
    'inbox.readExport': 'बैंक एक्सपोर्ट पढ़ें',
    'inbox.readFailed': 'एक्सपोर्ट पढ़ा नहीं जा सका।',
    'inbox.readResult':
      '{{created}} नए, {{duplicates}} पहले से इनबॉक्स में, {{unrecognized}} अन्य पंक्तियाँ छोड़ी गईं।',
    'inbox.readApplied':
      '{{applied}} सदस्य द्वारा बताई गई संख्या से मेल खाए और आवंटित हुए।',
    'inbox.reading': 'पढ़ा जा रहा है…',
    'inbox.refundAside':
      'धनवापसी आवंटित नहीं होती: इसे अलग रखें, और बताएँ कि इस पर क्या किया गया।',
    'inbox.remember':
      'इस भुगतानकर्ता को {{member}} के रूप में याद रखें, ताकि उनका अगला भुगतान अपने आप मिलान हो जाए',
    'inbox.reopen': 'फिर से खोलें',
    'inbox.reopened': 'फिर से खोला गया।',
    'inbox.setAside': 'अलग रखें',
    'inbox.setAsideDone': 'अलग रखा गया।',
    'inbox.setAsideHeading': 'यहाँ किसी चीज़ के लिए नहीं',
    'inbox.setAsideReason':
      'कारण: संस्था के अपने खातों के बीच ट्रांसफ़र, ऐसा अनुदान जिसका कोई दाता नहीं',
    'inbox.use': 'उपयोग करें',
    'instructions.bankDetailsDescription':
      'सार्वजनिक पेज पर राउटिंग और खाता नंबर से ही चेक और डेबिट धोखाधड़ी शुरू होती है। इन्हें तभी प्रकाशित करें जब संस्था ने ऐसा तय किया हो।',
    'instructions.bankDetailsOnRequest': 'माँगने पर दिए जाते हैं',
    'instructions.bankDetailsPublished': 'प्रकाशित',
    'instructions.changedByDescription':
      'पैसा कहाँ भेजा जाता है, इसे पिछली बार किसने बदला। साइट सेट करती है।',
    'instructions.contactDescription':
      'विवरण के लिए किससे पूछें: एक ईमेल पता या फ़ोन।',
    'instructions.globalDescription':
      'लोग वह पैसा कहाँ भेजते हैं जो कार्ड प्रोसेसर से होकर नहीं जाता। जिस तरीके की कोई पंक्ति नहीं, वह उपलब्ध नहीं होता।',
    'instructions.handleDescription':
      'वह ईमेल पता या फ़ोन नंबर जिस पर Zelle भुगतान जाते हैं।',
    'instructions.linkDescription': 'जहाँ कोई भुगतान करता है, या अधिक पढ़ता है।',
    'instructions.mailToDescription':
      'चेक कहाँ डाक से भेजा जाए, हर पंक्ति में पते की एक पंक्ति। खाली छोड़ने पर, उस कानूनी इकाई का डाक पता।',
    'instructions.linkHttps': 'लिंक https:// से शुरू होता है।',
    'instructions.nameRequired': 'बताएँ कि भुगतान के इस तरीके का नाम क्या है।',
    'instructions.oneRowEach':
      'हर तरीके की एक ही पंक्ति होती है; केवल “अन्य” दोहराया जा सकता है।',
    'instructions.paypalNeedsLink': 'PayPal की पंक्ति के लिए उसका लिंक ज़रूरी है।',
    'instructions.nameDescription': 'भुगतान के इस तरीके का नाम, जैसा लोग पढ़ते हैं।',
    'instructions.noteDescription':
      'आपकी अपनी एक छोटी टिप्पणी, हर भाषा में (“इस तरह हम तक कोई शुल्क नहीं पहुँचता”, “पाँच दिन का समय दें”)। बाकी सब साइट खुद लिखती है, हर भाषा में।',
    'instructions.offeredForDescription':
      'भुगतान का यह तरीका किसके लिए उपलब्ध है। खाली छोड़ने पर, सब कुछ: PayPal का दान बटन दान के लिए है, प्रवास के लिए नहीं।',
    'instructions.payeeDescription':
      'चेक किसके नाम बनाया जाए। खाली छोड़ने पर, मुख्य स्थान की कानूनी इकाई का कानूनी नाम।',
    'instructions.purposeBookings': 'पंजीकरण और प्रवास',
    'instructions.purposeDonations': 'दान',
    'instructions.purposeOrders': 'दुकान के ऑर्डर',
    'instructions.qrDescription':
      'स्कैन करने का कोड, जैसा बैंक या PayPal का ऐप देता है।',
    'instructions.recipientNameDescription':
      'वह नाम जो भुगतानकर्ता का बैंक उस पते के लिए दिखाएगा, ताकि उन्हें पता रहे कि पता सही है।',
    'instructions.way': 'भुगतान का तरीका',
    'instructions.ways': 'भुगतान के तरीके',
    'instructions.whereDescription':
      'नकद कहाँ लिया जाता है, एक वाक्य में (“कार्यालय में, मंगलवार से रविवार”)। खाली छोड़ने पर, “आने पर नकद भुगतान करें।”',
    'paymentReports.amountDescription':
      'सदस्य के अनुसार उसने कितना भेजा, मुद्रा की सबसे छोटी इकाई में।',
    'paymentReports.checkDescription':
      'चेक, जैसा लिखने वाला बताता है: बैंक का राउटिंग नंबर, खाते के अंतिम चार अंक, उस पर लिखी संख्या और तारीख। पूरा खाता नंबर कभी नहीं।',
    'paymentReports.checkAccountLast4': 'खाते के अंतिम चार अंक',
    'paymentReports.checkBank': 'बैंक',
    'paymentReports.checkNumber': 'चेक संख्या',
    'paymentReports.checkRouting': 'राउटिंग नंबर',
    'paymentReports.checkWrittenOn': 'चेक पर लिखी तारीख',
    'paymentReports.close': 'इसे बंद करें',
    'paymentReports.closeHeading': 'प्राप्त नहीं हुआ',
    'paymentReports.closeReason':
      'कारण: कुछ नहीं आया, यह संख्या किसी दूसरे भुगतान की है',
    'paymentReports.closed': 'बंद किया गया।',
    'paymentReports.closedReasonDescription': 'किसी व्यक्ति ने इसे क्यों बंद किया।',
    'paymentReports.collectionDescription':
      'वे भुगतान जो सदस्यों के अनुसार उन्होंने Zelle या चेक से भेजे। सूचना एक दावा है, पैसा नहीं: जब उसकी संख्या वाली बैंक की पंक्ति आवंटित होती है, या कोई व्यक्ति चेक को प्राप्त दर्ज करता है, तब यह निपटती है, और कुछ न आने पर बंद होती है।',
    'paymentReports.detailsDescription':
      'पैसा दर्ज होने के समय के लिए मॉड्यूल ने क्या रखा: दान किसके लिए है।',
    'paymentReports.docDescription':
      'वह रिकॉर्ड जिसके लिए यह है; दान के लिए कोई नहीं।',
    'paymentReports.entryDescription': 'वह भुगतान प्रविष्टि या दान जो इससे बना।',
    'paymentReports.failed': 'यह नहीं हो सका।',
    'paymentReports.incomingPaymentDescription':
      'बैंक की वह पंक्ति जिससे इसका मिलान हुआ, जहाँ हुआ।',
    'paymentReports.labelDescription': 'यह किसके लिए है, मॉड्यूल के शब्दों में।',
    'paymentReports.methodCheck': 'चेक',
    'paymentReports.notFoundAtDescription':
      'जब सूचना के बाद डिप्लॉयमेंट द्वारा तय कार्य दिवसों में (अन्यथा न बताया हो तो तीन) बैंक फ़ीड में इस संख्या का कुछ नहीं दिखा। रिकॉर्ड पर फिर से बकाया है और सदस्य से संख्या जाँचने को कहा गया; बाद में आने वाली पंक्ति भी इसे निपटा देती है।',
    'paymentReports.payerNameDescription':
      'जिस खाते से Zelle आया उस पर नाम, जैसा सदस्य ने बताया।',
    'paymentReports.plural': 'बताए गए भुगतान',
    'paymentReports.receive': 'प्राप्त के रूप में दर्ज करें',
    'paymentReports.receiveAmount': 'प्राप्त राशि',
    'paymentReports.receiveHeading': 'प्राप्त',
    'paymentReports.receiveIntro':
      'भुगतान को उसी चीज़ पर दर्ज करता है जिसके लिए वह है, आपके नाम से, मानो आपने उसे वहीं लिखा हो। एक्सपोर्ट पढ़े जाने पर बैंक की पंक्ति इससे जुड़ जाती है।',
    'paymentReports.received': 'दर्ज हो गया।',
    'paymentReports.referenceDescription':
      'Zelle लेन-देन संख्या, या चेक की संख्या, जैसी सदस्य ने लिखी।',
    'paymentReports.reportedAtDescription':
      'जब सदस्य ने यह सूचना दी या पिछली बार इसे सुधारा: चिह्नित होने से पहले के कार्य दिवस यहीं से गिने जाते हैं।',
    'paymentReports.restIsGiftDescription':
      'सदस्य ने कहा कि रिकॉर्ड की बकाया राशि से अधिक जो भी भेजा गया, उसे दान माना जाए। उसे दान में बाँटने की पुष्टि इनबॉक्स में आपको ही करनी है।',
    'paymentReports.resolvedAtDescription':
      'जब इसे निपटाया, वापस लिया या बंद किया गया।',
    'paymentReports.resolvedByDescription':
      'इसे किसने निपटाया या बंद किया; नियम ने किया हो तो कोई नहीं।',
    'paymentReports.resolvedRuleDescription':
      'वह नियम जिसने इसे निपटाया, जहाँ किसी व्यक्ति ने नहीं।',
    'paymentReports.singular': 'बताया गया भुगतान',
    'paymentReports.statusClosed': 'बंद',
    'paymentReports.statusOpen': 'खुला',
    'paymentReports.statusSettled': 'निपटाया गया',
    'paymentReports.statusWithdrawn': 'वापस लिया गया',
    'paymentReports.targetDescription': 'यह किसके लिए है, उसका मॉड्यूल में नाम।',
    'paymentReports.working': 'सहेजा जा रहा है…',
    'payerPairings.collectionDescription':
      'वे भुगतानकर्ता जिन्हें इनबॉक्स जानता है: वह सदस्य जिसके रूप में भुगतानकर्ता की पुष्टि हुई, या यह कि भुगतानकर्ता एक मध्यस्थ है जिसके भुगतान हमेशा कोई व्यक्ति आवंटित करता है।',
    'payerPairings.identityDescription':
      'भुगतानकर्ता एक ही वर्तनी में, जैसा स्रोत उसे जानता है, जैसे “zelle:jane q public”।',
    'payerPairings.intermediaryDescription':
      'फ़ंड प्रायोजक, दान मंच, समतुल्य दान कार्यक्रम: इसके भुगतान कभी अपने आप किसी सदस्य से नहीं मिलाए जाते।',
    'payerPairings.intermediaryUnpaired':
      'मध्यस्थ कई लोगों के लिए भुगतान करता है और किसी से नहीं जोड़ा जाता।',
    'payerPairings.memberOrIntermediary':
      'सदस्य बताएँ, या भुगतानकर्ता को मध्यस्थ चिह्नित करें।',
    'payerPairings.labelDescription': 'भुगतानकर्ता, जैसा स्रोत ने लिखा।',
    'payerPairings.plural': 'भुगतानकर्ता मिलान',
    'payerPairings.singular': 'भुगतानकर्ता मिलान',
    stripeCustomerDescription:
      'इस खाते के लिए Stripe की Customer आईडी, जो तब बनती है जब किसी मॉड्यूल को पहली बार इसकी ज़रूरत हो। यह कार्ड का डेटा नहीं है; कभी हाथ से संपादित नहीं होती।',
    'entries.amountDescription': 'मुद्रा की सबसे छोटी इकाई में।',
    'entries.checkNeedsNumber': 'चेक के साथ उसका नंबर ज़रूरी है।',
    'entries.description':
      'हर भुगतान की एक पंक्ति, चाहे उसे किसी ने भी दर्ज किया हो। चुकाई गई राशि इनका योग है।',
    'methods.bank-transfer': 'बैंक ट्रांसफ़र (ACH, wire)',
    'methods.card': 'कार्ड',
    'methods.cash': 'नकद',
    'methods.check': 'चेक',
    'methods.other': 'अन्य',
    'methods.paypal': 'PayPal',
    'methods.zelle': 'Zelle',
    'entries.payment': 'भुगतान',
    'entries.payments': 'भुगतान',
    'entries.processorMethodDescription':
      'प्रोसेसर भुगतान के साधन को किस नाम से पुकारता है (link, us_bank_account); प्रोसेसर का अपना रिकॉर्ड संदर्भ से मिलता है।',
    'entries.receivedAtDescription': 'पैसा कब मिला; ख़ाली छोड़ने पर अभी का समय।',
    'entries.referenceDescription':
      'चेक का नंबर (ज़रूरी), भुगतानकर्ता जो पुष्टि दिखा सके, प्रोसेसर की id।',
    'entries.sources.inbox': 'इनबॉक्स से आवंटित',
    'entries.sources.processor': 'प्रोसेसर द्वारा दर्ज',
    'entries.sources.staff': 'स्टाफ़ द्वारा दर्ज',
  },
}

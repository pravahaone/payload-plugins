import type { PluginDefaultTranslationsObject } from '../types'

// shortcut: no `Language` and not in the map, since Payload's panel has no
// Hindi; it joins `../index.ts` when Payload's languages do.
/** The profile module's panel strings in Hindi, key for key with `en.ts`. */
export const hiTranslations: PluginDefaultTranslationsObject = {
  profile: {
    birthdateDescription:
      'वैकल्पिक; एक बार देने पर, पूरी तारीख: वर्ष, महीना और दिन। पुराने रिकॉर्ड में इसका केवल कुछ हिस्सा हो सकता है, जिसे स्टाफ़ यहाँ ठीक कर सकता है या हटा सकता है। एन्क्रिप्ट करके सहेजा जाता है: इसे यहाँ खोजा, क्रमबद्ध या फ़िल्टर नहीं किया जा सकता, और डेटाबेस बैकअप से यह उजागर नहीं होता। एडमिन फिर भी इसे पढ़ सकता है।',
    'contact.addressPrimary': 'प्राथमिक',
    'contact.addressPrimaryDescription':
      'डाक भेजने और कर पत्रों के लिए उपयोग होता है।',
    'contact.phonePrimary': 'प्राथमिक',
    'contact.phonePrimaryDescription':
      'जब केवल एक नंबर दिखाया जा सकता हो, तब यही उपयोग होता है।',
    'contact.verificationRequestedAtDescription':
      'पिछली बार कोड कब माँगा गया — अनुरोधों के बीच का प्रतीक्षा समय इसी पर आधारित है।',
    'contact.verifiedDescription':
      'इस नंबर पर भेजे गए एक बार के कोड से प्रमाणित। सिस्टम इसे सेट करता है; किसी और तरीक़े से सत्यापित नंबर के लिए स्टाफ़ इसे हाथ से सेट कर सकता है।',
    deathDateDescription:
      'व्यक्ति की मृत्यु की तारीख, यदि पता हो - जैसा स्टाफ़ या परिवार ने बताया। memorializedAt से अलग (जब स्टाफ़ ने ऊपर स्मारक खाता बनाने की कार्रवाई की), जो कुछ दिन या हफ़्ते बाद हो सकती है।',
    deletionRequestedAtDescription:
      'तब सेट होता है जब खाताधारक स्वयं खाता बंद करने का अनुरोध करता है, रद्द करने या पुष्टि करने पर हट जाता है। केवल स्टाफ़ को दिखने वाला संकेत - असली अधिकार deletionToken में है।',
    documentCategoryDescription:
      '“कर रसीद” वार्षिक पत्र वाला काम अपने आप सेट करता है, या स्टाफ़ किसी पुराने स्कैन किए पत्र को जोड़ते समय। बाकी सब “सामान्य” रहता है।',
    documentCategoryGeneral: 'सामान्य',
    documentCategoryTaxReceipt: 'कर रसीद',
    documentContextDescription:
      'डाउनलोड लिंक के साथ दिखाया जाने वाला वैकल्पिक संदर्भ।',
    documentDescription:
      'किसी एक खास सदस्य के लिए अपने खाते से डाउनलोड करने की फ़ाइलें - कर रसीद, हस्ताक्षरित समझौता। सार्वजनिक करने वाली किसी चीज़ के लिए नहीं; उसके लिए Media का उपयोग करें।',
    documentOwnerDescription: 'वह सदस्य जो इस फ़ाइल को देख और डाउनलोड कर सकता है।',
    documentTitleDescription:
      'सदस्य को डाउनलोड के नाम के रूप में दिखाया जाता है - “2025 दान रसीद”, फ़ाइल का मूल नाम नहीं।',
    documentUploadedByDescription: 'साइन इन किए स्टाफ़ सदस्य से अपने आप भरा जाता है।',
    emailAddressDescription:
      'हर प्रोफ़ाइल में अद्वितीय - यह केवल एडमिन के लिए क्यों है जबकि पूरा ऐरे पहले से है, यह emailGroup.ts में देखें।',
    emailOnePrimary: 'केवल एक ईमेल पता प्राथमिक हो सकता है।',
    emailIsPrimaryDescription:
      'इस प्रोफ़ाइल के साइन-इन ईमेल को दर्शाता है। ठीक एक पंक्ति true - mirrorPrimaryEmail इसे और users.email को एक ही बार में मेल में रखता है।',
    emailLinkedAccountIdDescription:
      'Better Auth की `account` पंक्ति (उसकी अपनी id, प्रदाता की accountId नहीं) जिसने पिछली बार इस पते को सत्यापित किया - जब कई खाते एक ही प्रदाता से जुड़े हों तो कौन-सा ईमेल किस जुड़े खाते का है। डिस्कनेक्ट पर `provider` के साथ हट जाता है।',
    emailProviderApple: 'Apple',
    emailProviderDescription:
      'किस OAuth प्रदाता ने पिछली बार इस पते को सत्यापित किया, यदि किसी ने - “X से जुड़ा” बैज इसी से दिखता है। केवल सिस्टम सेट करता है।',
    emailProviderGoogle: 'Google',
    emailsDescription:
      'इस प्रोफ़ाइल का हर सत्यापित पता। ठीक एक प्राथमिक होता है और ऊपर के साइन-इन ईमेल को दर्शाता है। सिस्टम सँभालता है - सदस्य इन्हें खाते के पेज से बदलते हैं, यहाँ कभी नहीं।',
    emailVerifiedDescription:
      'पते की पुष्टि होने पर Better Auth सेट करता है, या सोशल साइन-इन पर प्रदाता।',
    erasedAtDescription:
      'POST /api/users/:id/erase से सेट होता है। इसके होने का मतलब है कि इस पंक्ति के व्यक्तिगत फ़ील्ड मिटा दिए गए हैं और पंक्ति केवल एक निशान है।',
    group: 'लोग',
    imageDescription: 'सोशल प्रदाता से मिला अवतार URL। यह Payload अपलोड नहीं है।',
    journalCreatedByDescription:
      'यह किसने किया: रिकॉर्ड होते समय साइन इन किया खाता। शेल, वेबहुक या ईमेल से भेजे लिंक से किए बदलाव के लिए खाली।',
    journalDescription:
      'केवल जोड़ा जा सकता है। प्रविष्टियाँ कोई भी संपादित या हटा नहीं सकता — गलती दूसरी प्रविष्टि से सुधारें।',
    journalDetailDescription:
      'क्या हुआ और क्यों: अनुरोध कैसे आया, पहचान कैसे जाँची गई, किसने अनुमति दी। यह व्यक्तिगत डेटा है, डेटा एक्सेस अनुरोध पर बताया जा सकता है, और मिटाए जाने पर हटा दिया जाता है जबकि प्रविष्टि बनी रहती है।',
    journalDetailErasedDescription:
      'तब सेट होता है जब व्यक्ति का डेटा मिटाया गया और इस प्रविष्टि का मुक्त पाठ हटाया गया। घटना और उसकी तारीख जान-बूझकर रखी जाती हैं।',
    journalEventAgeRestricted: 'आयु सीमा से कम के रूप में चिह्नित',
    journalEventClosed: 'खाता बंद किया गया',
    journalEventClosureRequested: 'खाता बंद करने का अनुरोध',
    journalEventDescription:
      'मुक्त पाठ के बजाय तय शब्दावली, ताकि रिकॉर्ड फ़िल्टर किया जा सके और एक घटना का पूरे डिप्लॉयमेंट में एक ही अर्थ हो।',
    journalEventEmailAdded: 'ईमेल पता जोड़ा गया',
    journalEventEmailChanged: 'ईमेल पता बदला गया',
    journalEventErased: 'मिटाया गया',
    journalEventErasureRequested: 'मिटाने का अनुरोध (अनुच्छेद 17)',
    journalEventMemorialized: 'स्मारक खाता बनाया गया',
    journalEventOther: 'अन्य',
    journalEventPhoneChanged: 'प्राथमिक फ़ोन नंबर बदला गया',
    journalEventPhoneVerified: 'फ़ोन नंबर सत्यापित',
    journalEventRecordsReassigned: 'रिकॉर्ड दूसरी प्रोफ़ाइल को सौंपे गए',
    journalEventRelationshipChanged: 'संबंध जोड़ा या हटाया गया',
    journalEventRestored: 'खाता बहाल किया गया',
    journalEventRolesChanged: 'भूमिकाएँ बदली गईं',
    journalEventSarAnswered: 'डेटा एक्सेस अनुरोध का उत्तर दिया गया',
    journalEventTiersChanged: 'स्तर बदले गए',
    journalUserDescription: 'वह खाता जिसके बारे में यह प्रविष्टि है।',
    localeResetFromDescription:
      'तब अपने आप सेट होता है जब साइन-इन पर पता चलता है कि इस खाते की पसंदीदा भाषा अब समर्थित नहीं है - खाते के पेज पर एक बार की सूचना के लिए दर्ज करता है कि भाषा किससे बदली गई। सूचना हटाने पर हट जाता है।',
    memorializedAtDescription:
      'POST /api/users/:id/memorialize से सेट होता है। खाते और उसके इतिहास को बनाए रखते हुए साइन-इन रोकता है और मेल भेजना बंद करता है। अब मामले कौन सँभालता है, इसे उनके खाते पर “के मामले सँभालते हैं” संबंध के रूप में दर्ज करें — साझा लॉगिन विवरण कभी नहीं।',
    mergeDescription:
      'खातों के विलय की एक कोशिश का प्रक्रिया रिकॉर्ड। mergeUsers.ts और इस कलेक्शन की अपनी शुरुआती टिप्पणी देखें।',
    mergeLoserConfirmedAtDescription:
      'जब हटने वाले खाते की ओर का लिंक क्लिक किया गया।',
    mergeLoserDescription:
      'वह खाता जो विलय में समा जाता है और फिर पूरी तरह हटा दिया जाता है। हटाए जाने पर यह अपने आप खाली हो जाता है - कलेक्शन की शुरुआती टिप्पणी देखें।',
    mergeLoserEmailSnapshotDescription:
      'अनुरोध के समय हटने वाले खाते का प्राथमिक पता - हटाए जाने के बाद उस खाते की पहचान का एकमात्र स्थायी निशान। कलेक्शन की शुरुआती टिप्पणी देखें।',
    mergeNoteDescription:
      'अनुरोध के समय दर्ज वैकल्पिक स्टाफ़ संदर्भ (डुप्लिकेट का पता कैसे चला, आदि)। मुक्त पाठ - डेटा एक्सेस अनुरोध पर बताया जा सकता है, UserJournal.detail जैसी ही सावधानी रखें।',
    mergeRequestedByDescription: 'वह स्टाफ़ सदस्य जिसने विलय का यह अनुरोध शुरू किया।',
    mergeStatusCancelled: 'रद्द',
    mergeStatusCompleted: 'पूरा हुआ',
    mergeStatusConfirmed: 'पुष्टि हो गई, चलाने के लिए तैयार',
    mergeStatusExpired: 'समाप्त',
    mergeStatusPending: 'पुष्टि लंबित',
    mergeSurvivorConfirmedAtDescription:
      'जब बने रहने वाले खाते की ओर का लिंक क्लिक किया गया।',
    mergeSurvivorDescription: 'वह खाता जो विलय के बाद बना रहता है।',
    mergeSurvivorEmailSnapshotDescription:
      'अनुरोध के समय बने रहने वाले खाते का प्राथमिक पता। `survivor` भरे जाने के बाद भी रखा जाता है, ताकि वह खाता बाद में खुद हटा दिया जाए या उसका पता बदल जाए तब भी रिकॉर्ड पढ़ा जा सके।',
    minorRestrictedAtDescription:
      'तब अपने आप सेट होता है जब जन्म तिथि के अनुसार यह व्यक्ति डिप्लॉयमेंट की आयु सीमा से कम है: मार्केटिंग की सहमति वापस ले ली जाती है और खाता चिह्नित हो जाता है। यह साइन-इन नहीं रोकता, और बालिग होने पर अपने आप नहीं हटता — कोई व्यक्ति इसे हटाता है, ताकि रिकॉर्ड रहे कि किसने तय किया कि खाते को फिर से मेल भेजा जा सकता है।',
    nameDescription:
      'पहला नाम या उपनाम सेट होने पर उन्हीं से बनता है। Better Auth को यह फ़ील्ड चाहिए और सोशल साइन-अप पर वह इसे सीधे लिखता है, इसीलिए यह वर्चुअल नहीं बल्कि सहेजा जाता है।',
    noteAuthorDescription: 'साइन इन किए स्टाफ़ सदस्य से अपने आप भरा जाता है।',
    noteBodyDescription:
      'इसे ऐसे लिखें मानो व्यक्ति इसे पढ़ेगा: डिफ़ॉल्ट रूप से वह पढ़ सकता है, और छिपाने पर भी यह डेटा एक्सेस अनुरोध पर बताया जा सकता है। तथ्यात्मक और स्पष्ट रहें; चरित्र पर कोई टिप्पणी नहीं।',
    noteDescription:
      'स्टाफ़ के अवलोकन। डिफ़ॉल्ट रूप से व्यक्ति को दिखते हैं — इन्हें ऐसे लिखें मानो वह पढ़ेगा, क्योंकि वह पढ़ सकता है।',
    noteUserDescription: 'वह व्यक्ति जिसके बारे में यह नोट है।',
    noteVisibleToSubjectDescription:
      'जान-बूझकर डिफ़ॉल्ट रूप से चालू। केवल उस रिकॉर्ड के लिए अनटिक करें जिसे रखना ज़रूरी है पर दिखाना नहीं — सुरक्षा से जुड़ा मामला इसका साफ़ उदाहरण है। छिपाने से यह डेटा एक्सेस अनुरोध से बाहर नहीं होता।',
    pendingLinkAddressDescription: 'सत्यापन की प्रतीक्षा में पता।',
    pendingLinkOwnerDescription: 'वह प्रोफ़ाइल जिसने यह पता जोड़ने को कहा।',
    pendingLinkTokenDescription:
      'एक बार उपयोग के लिए - उपयोग होते ही पंक्ति हटा दी जाती है।',
    phoneNumberDescription:
      'निकाला गया: नीचे की फ़ोन सूची से सत्यापित प्राथमिक नंबर। SMS कोड यहीं जाते हैं।',
    phoneNumberVerifiedDescription: 'phoneNumber के साथ निकाला जाता है।',
    'pronounOptions.he-him': 'वह (he/him)',
    'pronounOptions.she-her': 'वह (she/her)',
    'pronounOptions.they-them': 'वे (they/them)',
    pronouns: 'सर्वनाम',
    pronounsDescription: 'जैसा यह व्यक्ति स्वयं बताता है।',
    relationship: 'संबंध',
    relationshipNoteDescription:
      'वैकल्पिक संदर्भ। दोनों लोगों का व्यक्तिगत डेटा, डेटा एक्सेस अनुरोध पर किसी को भी बताया जा सकता है: तथ्यात्मक रखें।',
    relationships: 'संबंध',
    relationshipsDescription:
      'केवल स्टाफ़ के लिए। उपयोगकर्ताओं को कभी नहीं दिखाया जाता, और कोई अधिकार नहीं देता — न साझा दृश्य, न साइन-इन, और सबसे बढ़कर कोई भूमिका नहीं मिलती।',
    relationshipTypeAffairsHandledBy: 'मामले सँभालते हैं',
    relationshipTypeChildren: 'संतान',
    relationshipTypeColleague: 'सहकर्मी',
    relationshipTypeHandlesAffairs: 'के मामले सँभालते हैं',
    relationshipTypeKnows: 'मित्र / परिचित',
    relationshipTypeParent: 'माता-पिता',
    relationshipTypeRelatedTo: 'अन्य परिजन',
    relationshipTypeSibling: 'भाई-बहन',
    relationshipTypeSpouse: 'पति/पत्नी या साथी',
    tiers: 'स्तर',
    tiersDescription:
      'संस्था में व्यक्ति की स्थिति, जो उन्हें उनके खाता पृष्ठ पर और स्टाफ़ को दिखती है, जनता को कभी नहीं। एक स्तर अपने ऊपर के स्तर भी साथ लाता है; उनमें से किसी को हटाने के लिए पहले उसके नीचे का स्तर हटाएँ।',
    termsAcceptedAtDescription: 'जब उन्होंने इसे स्वीकार किया। अपने आप सेट होता है।',
    termsAcceptedVersionDescription:
      'शर्तों के दस्तावेज़ का वह संस्करण जिसे इस उपयोगकर्ता ने स्वीकार किया। साइन-अप पर सेट होता है - हाथ से संपादित नहीं होता।',
    twoFactorOtpChannelDescription:
      'दूसरे चरण के वन-टाइम कोड कहाँ भेजे जाते हैं। SMS ऑथेंटिकेटर ऐप से कम सुरक्षित है (सिम स्वैप); यह इसलिए दिया गया है कि जिस सदस्य के पास ऑथेंटिकेटर नहीं है, उसके पास भी दूसरा चरण रहे।',
    twoFactorOtpChannelEmail: 'ईमेल',
    twoFactorOtpChannelSms: 'प्राथमिक फ़ोन पर टेक्स्ट संदेश (SMS)',
    'users.deviceTimezoneDescription':
      'उनके डिवाइस ने आख़िरी बार जो समय क्षेत्र बताया; जब तक उनका अपना समय क्षेत्र सेट नहीं है (स्वतः पहचान), ईमेल इसी का उपयोग करते हैं। इसे साइट लिखती है, कोई व्यक्ति नहीं।',
    'users.preferences': 'प्राथमिकताएँ',
    'users.preferredLocaleDescription':
      'वे साइट किस भाषा में देखना पसंद करते हैं। सेट न होने पर ब्राउज़र से स्वतः पहचानी जाती है।',
    'users.publicIdDescription':
      'सिस्टम से बना बाहरी संदर्भ। अद्वितीय होने की गारंटी नहीं। कभी संपादित नहीं किया जा सकता।',
    'users.timezoneDescription':
      'IANA समय क्षेत्र पहचानकर्ता, जैसे “Asia/Tokyo”। सेट न होने पर ब्राउज़र से स्वतः पहचाना जाता है। तारीख़ और समय दिखाने में इसका उपयोग होता है।',
    'panel.merge.cancel': 'यह अनुरोध रद्द करें',
    'panel.merge.cancelled':
      'रद्द किया गया। नई स्थिति देखने के लिए यह पेज फिर से लोड करें।',
    'panel.merge.cancelling': 'रद्द किया जा रहा है…',
    'panel.merge.couldNotCancel': 'यह अनुरोध रद्द नहीं हो सका। फिर से प्रयास करें।',
    'panel.merge.couldNotStart': 'विलय शुरू नहीं हो सका।',
    'panel.merge.discarded': 'छोड़े गए: {{items}}।',
    'panel.merge.emailsSent':
      'दोनों पतों पर पुष्टि ईमेल भेजे गए। दोनों की पुष्टि तक कुछ भी विलय नहीं होता — User Merge Requests में नई पंक्ति देखें।',
    'panel.merge.emailsFailed':
      'विलय का अनुरोध बन गया, पर पुष्टि ईमेल इन्हें नहीं भेजा जा सका: {{sides}}। क्लिक की प्रतीक्षा करने से पहले मेल लॉग जाँचें।',
    'panel.merge.execute': 'विलय करें',
    'panel.merge.executeDescription':
      'दोनों खातों की ईमेल से पुष्टि हो गई है। इसे पलटा नहीं जा सकता — चलते ही हटने वाला खाता पूरी तरह हटा दिया जाता है। यह पक्का करने के लिए कि आप अभी इन्हीं दो खातों की बात कर रहे हैं, हर खाते का वर्तमान ईमेल पता लिखें (ज़रूरी नहीं कि वह वही हो जो यह अनुरोध बनाते समय था)।',
    'panel.merge.executeHeading': 'यह विलय करें',
    'panel.merge.failed': 'विलय विफल रहा। फिर से प्रयास करें।',
    'panel.merge.inProgress': 'इनमें से एक खाते का विलय अनुरोध पहले से चल रहा है।',
    'panel.merge.loserEmailPlaceholder': 'हटने वाले खाते का वर्तमान ईमेल',
    'panel.merge.loserLabel': 'डुप्लिकेट खाते का ईमेल',
    'panel.merge.loserPlaceholder': 'duplicate-account@example.com',
    'panel.merge.merged': 'विलय हो गया। हटने वाला खाता अब नहीं है।',
    'panel.merge.merging': 'विलय हो रहा है…',
    'panel.merge.noteLabel': 'नोट (वैकल्पिक)',
    'panel.merge.notePlaceholder': 'वैकल्पिक नोट — डुप्लिकेट का पता कैसे चला, आदि।',
    'panel.merge.reload': 'यह पेज फिर से लोड करें — अनुरोध अब पूरा हो गया है।',
    'panel.merge.repointed': 'दूसरे खाते पर ले जाए गए: {{items}}।',
    'panel.merge.start': 'विलय शुरू करें',
    'panel.merge.startDescription':
      'यह खाता बना रहता है। दूसरे (डुप्लिकेट) खाते का ईमेल लिखें — जब तक दोनों पते ईमेल से पुष्टि न करें और उसके बाद कोई स्टाफ़ सदस्य इसे न चलाए, कुछ भी विलय नहीं होता।',
    'panel.merge.startHeading': 'किसी डुप्लिकेट खाते का इस खाते में विलय करें',
    'panel.merge.starting': 'शुरू हो रहा है…',
    'panel.merge.survivorEmailPlaceholder': 'बने रहने वाले खाते का वर्तमान ईमेल',
    'panel.verification.alreadyVerified':
      'यह पता अभी-अभी सत्यापित हुआ — कुछ नहीं भेजा गया।',
    'panel.verification.couldNotSend': 'भेजा नहीं जा सका। फिर से प्रयास करें।',
    'panel.verification.resend': 'सत्यापन ईमेल फिर से भेजें',
    'panel.verification.sending': 'भेजा जा रहा है…',
    'panel.verification.sent': 'भेजा गया',
    'panel.verification.sentNote': 'भेजा गया। पहुँचने में कुछ मिनट लग सकते हैं।',
  },
}

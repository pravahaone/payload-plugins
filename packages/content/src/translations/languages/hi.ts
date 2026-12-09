import type { PluginDefaultTranslationsObject } from '../types'

// shortcut: no `Language` and not in the map, since Payload's panel has no
// Hindi; it joins `../index.ts` when Payload's languages do.
/** The content module's panel strings in Hindi, key for key with `en.ts`. */
export const hiTranslations: PluginDefaultTranslationsObject = {
  content: {
    address: 'पता',
    addressDescription: 'यह कहाँ स्थित है, जितना ज्ञात है: सड़क, शहर, या दोनों।',
    biographies: 'जीवनियाँ',
    biography: 'जीवनी',
    biographyDescription:
      'किसी ऐसे व्यक्ति का छोटा सार्वजनिक परिचय जिसकी साइट बात करती है — कोई वक्ता, लेखक, किसी उद्धरण का स्रोत। यह खाता नहीं है: यहाँ से कोई साइन इन नहीं करता, और यहाँ कुछ भी किसी खाते से नहीं आता।',
    biographyText: 'जीवनी',
    biographyTextDescription: 'कुछ वाक्य, जैसे कार्ड या बायलाइन में दिखते हैं।',
    born: 'जन्म',
    coordinates: 'निर्देशांक',
    coordinatesDescription:
      'मानचित्र पर पिन के लिए। दशमलव डिग्री में; उत्तर और पूर्व धनात्मक हैं।',
    description: 'विवरण',
    descriptionDescription: 'कुछ वाक्य, जैसे कार्ड में दिखते हैं।',
    'dates.circa': 'लगभग',
    'dates.date': 'तारीख़',
    'dates.end': 'तक',
    'dates.endBeforeStart': 'अंत की तारीख़ शुरुआत से पहले है।',
    'dates.endDescription': 'अवधि के लिए: यह कब समाप्त हुई, उतनी ही सटीकता से।',
    'dates.precision': 'कहाँ तक ज्ञात है',
    'dates.precisionDescription':
      'तारीख़ का कितना हिस्सा ज्ञात है। महीना या साल उसके पहले दिन के रूप में रखा जाता है; जो तारीख़ किसी को ज्ञात नहीं, वह खाली छोड़ी जाती है।',
    'dates.precisions.day': 'दिन',
    'dates.precisions.month': 'महीना',
    'dates.precisions.year': 'साल',
    died: 'निधन',
    earlierName: 'पूर्व नाम',
    earlierNameDescription:
      'वह नाम जिससे वे पहले जाने जाते थे, जैसे जन्म के समय का नाम। वैकल्पिक।',
    facilities: 'सुविधाएँ',
    facility: 'सुविधा',
    facilityDescription:
      'संस्था की अपनी ज़मीन पर बनी कोई चीज़ — कोई हॉल, इमारत, कोर्स, राइड — जिसका नाम दूसरे दस्तावेज़ लेते हैं। यह केंद्र नहीं है: इसका अपना कोई पता नहीं, यहाँ कुछ बुक नहीं होता, और यह फ़ुटर में नहीं होती।',
    hoursDescription: 'यह कब खुली रहती है, जहाँ यह उस केंद्र से अलग हो जिसमें यह है।',
    coordinatesBoth: 'दोनों निर्देशांक दें या कोई भी नहीं।',
    kind: 'प्रकार',
    kindDescription: 'कौन-सा प्रकार, उस आइकन के लिए जिसके साथ यह दिखता है।',
    latitude: 'अक्षांश',
    longitude: 'देशांतर',
    'languages.bn': 'बांग्ला',
    'languages.es': 'स्पैनिश',
    'languages.fr': 'फ़्रेंच',
    'languages.hi': 'हिंदी',
    'languages.sa': 'संस्कृत',
    name: 'नाम',
    nameInScript: 'अपनी लिपि में नाम',
    nameInScriptDescription:
      'नाम, जैसे उसकी अपनी भाषा उसे लिखती है; उस भाषा के चिह्न के साथ दिखाया जाता है ताकि सही फ़ॉन्ट और उच्चारण इस्तेमाल हो। वैकल्पिक।',
    nameLanguage: 'उसकी भाषा',
    languageRequired: 'बताएँ कि यह किस भाषा में लिखा है।',
    people: 'लोग',
    peopleDescription: 'यह किनके जीवन का हिस्सा है।',
    picture: 'चित्र',
    place: 'स्थान',
    placeDescription:
      'कोई जगह जिसका साइट पर ज़िक्र है और जिस पर यहाँ कुछ निर्भर नहीं — कोई इमारत, कस्बा, शहर, कहीं और का कोई परिसर। यह केंद्र नहीं है: वहाँ कुछ बुक नहीं होता, न कुछ आयोजित होता है, न कुछ जमा होता है।',
    places: 'स्थान',
    portrait: 'पोर्ट्रेट',
    role: 'भूमिका',
    roleDescription: 'एक पंक्ति: कोई भूमिका, पद या संबद्धता।',
    summary: 'सारांश',
    summaryDescription: 'एक-दो वाक्य, जैसे समयरेखा में दिखते हैं।',
    tenure: 'कार्यकाल',
    tenureDescription:
      'तारीख़ें या अवधि, जैसे कार्ड में पोर्ट्रेट के नीचे दिखती हैं: “1921–1987”, “अध्यक्ष 1998–2011”।',
    quote: 'उद्धरण',
    quoteChecked: 'जाँचा गया',
    quoteCheckedAgainst: 'किससे',
    quoteCheckedBy: 'किसने',
    quoteCheckedDescription:
      'किसने शब्दों को उनके स्रोत से मिलाया, किस संस्करण से, और कब। उद्धरण तभी प्रकाशित होता है जब इसमें लिखा हो कि उसे किससे जाँचा गया।',
    quoteCheckedOn: 'कब',
    quoteCite: 'ऑनलाइन पता',
    quoteDescription:
      'अपने स्रोत से जाँचा हुआ एक कथन, जिसे पृष्ठ और पोस्ट उद्धृत करते हैं: साइट की हर भाषा में उसके शब्द, अगर वह पहले किसी दूसरी भाषा में कहा गया तो मूल, किसने कहा और वह कहाँ से है।',
    quoteOriginal: 'मूल',
    quoteOriginalDescription:
      'शब्द, जैसे पहली बार कहे या लिखे गए, उनकी अपनी लिपि में, जहाँ वह साइट की भाषा नहीं है। अनुवाद के नीचे, उसकी भाषा के चिह्न के साथ दिखाए जाते हैं।',
    quoteOriginalLanguage: 'उसकी भाषा',
    quoteReference: 'संदर्भ',
    quoteReferenceDescription: 'खंड, भाग, पृष्ठ या तारीख़।',
    quoteSpeaker: 'किसने कहा',
    quoteText: 'शब्द',
    quoteTextDescription:
      'पाठक की भाषा में: साइट की हर भाषा में अनुवाद, या जहाँ शब्द उसी भाषा में कहे गए, वहाँ स्वयं वे शब्द।',
    quoteTranslator: 'किसका अनुवाद',
    quoteTranslatorDescription: '“हमारा अनुवाद”, या प्रकाशित अनुवाद, श्रेय सहित।',
    quoteTransliteration: 'लिप्यंतरण',
    quoteTransliterationDescription:
      'मूल, लैटिन अक्षरों में, ज़ोर से पढ़ने के लिए। वैकल्पिक।',
    quoteUnchecked:
      'प्रकाशित करने से पहले शब्दों को उनके स्रोत से जाँचें, और बताएँ कि किससे जाँचा।',
    quoteWork: 'कृति',
    quotes: 'उद्धरण',
    timelineEntries: 'समयरेखा प्रविष्टियाँ',
    timelineEntry: 'समयरेखा प्रविष्टि',
    timelineEntryDescription:
      'तारीख़ वाला एक पल जिसे साइट बताती है — कोई स्थापना, कोई उद्घाटन, कोई वर्षगाँठ — साथ में यह किनके जीवन का हिस्सा है, कहाँ, और कौन-सा केंद्र। किसी पृष्ठ पर समयरेखा इन्हीं की सूची है।',
    title: 'शीर्षक',
    when: 'कब',
    whenDescription:
      'जितना ज्ञात हो: एक दिन, महीना या साल, ज़रूरत हो तो लगभग, और अवधि के लिए अंत।',
    linkNone: 'कहीं नहीं',
    linkPage: 'एक पृष्ठ',
    linkUrl: 'कहीं और का पृष्ठ',
    whereToSend: 'पाठक को कहाँ भेजें',
    whereToSendDescription:
      'वह पृष्ठ जो पूरी कहानी बताता है, कहीं और का पृष्ठ, या कहीं नहीं। यहाँ एक बार रखा जाता है, ताकि हर ज़िक्र एक ही जगह लिंक करे।',
    'albums.access': 'कौन देख सकता है',
    'albums.accessDescription':
      'सभी, साइन इन किया हुआ कोई भी, या एक समूह। हर फ़ोटो की भी अपनी सेटिंग होती है, और पाठक को दोनों की शर्त पूरी करनी होती है।',
    'albums.collectionDescription':
      'फ़ोटो के सेट; प्रकाशित होने के बाद हर एक को वही लोग देखते हैं जिन्हें उसकी सेटिंग बताती है। उसकी फ़ोटो एल्बम फ़ोटो में जोड़ी जाती हैं, और पैनल के बाहर कोई उन्हें देखे, इससे पहले हर एक की समीक्षा होती है।',
    'albums.consent.altMissing':
      '{{count}} स्वीकृत फ़ोटो में साइट की डिफ़ॉल्ट भाषा में अभी वैकल्पिक टेक्स्ट नहीं है। प्रकाशित करने से पहले इसे लिखें।',
    'albums.consent.at': 'कब',
    'albums.consent.by': 'किसने',
    'albums.consent.description':
      'हर बार प्रकाशित करते समय पूछा जाता है, और किसने व कब पुष्टि की, इसके साथ रखा जाता है।',
    'albums.consent.required': 'एल्बम प्रकाशित करने से पहले इसकी पुष्टि करें।',
    'albums.consent.stored': 'पिछली पुष्टि',
    'albums.consent.storedDescription':
      'एल्बम पिछली बार प्रकाशित होते समय ऊपर के वाक्य की पुष्टि किसने की, कब, और उस समय वाक्य क्या था।',
    'albums.consent.storedWording': 'किस बात की पुष्टि हुई',
    'albums.consent.wording':
      'इस एल्बम की फ़ोटो में पहचाने जा सकने वाले हर व्यक्ति ने दिखाए जाने की सहमति दी है, और पहचाना जा सकने वाला कोई भी बच्चा माता-पिता या अभिभावक की सहमति के बिना नहीं दिखाया गया है।',
    'albums.cover': 'कवर',
    'albums.coverDescription':
      'एल्बम की अपनी फ़ोटो में से एक। सार्वजनिक एल्बम को ऐसी फ़ोटो चाहिए जो स्वीकृत और सार्वजनिक हो।',
    'albums.coverNotPublic':
      'सार्वजनिक एल्बम का कवर उसकी अपनी फ़ोटो में से एक होता है, जो स्वीकृत और सार्वजनिक हो।',
    'albums.coverRequired':
      'सार्वजनिक एल्बम को एक कवर चाहिए: एक स्वीकृत, सार्वजनिक फ़ोटो।',
    'albums.date': 'तारीख़',
    'albums.dateDescription': 'फ़ोटो कब ली गईं, एल्बमों का क्रम तय करने के लिए।',
    'albums.description': 'विवरण',
    'albums.descriptionDescription': 'एल्बम के बारे में कुछ वाक्य।',
    'albums.group': 'फ़ोटो',
    'albums.photos.access': 'कौन देख सकता है',
    'albums.photos.accessDescription':
      'साइन इन किया हुआ कोई भी, जब तक आप कुछ और न चुनें। पाठक को एल्बम की सेटिंग की शर्त भी पूरी करनी होती है, इसलिए फ़ोटो अपने एल्बम से ज़्यादा सीमित हो सकती है, ज़्यादा खुली कभी नहीं।',
    'albums.photos.album': 'एल्बम',
    'albums.photos.caption': 'कैप्शन',
    'albums.photos.captionDescription': 'फ़ोटो के साथ दिखाया जाता है।',
    'albums.photos.collectionDescription':
      'एल्बमों की फ़ोटो, हर एक की एक फ़ाइल। यहाँ की कोई भी चीज़ तब तक पैनल के बाहर नहीं दिखती जब तक वह स्वीकृत न हो और उसका एल्बम प्रकाशित न हो।',
    'albums.photos.people': 'इसमें कौन है',
    'albums.photos.peopleBeforeApproval':
      'स्वीकृत करने से पहले बताएँ कि फ़ोटो में किसे पहचाना जा सकता है।',
    'albums.photos.peopleDescription': 'फ़ोटो में किसे पहचाना जा सकता है।',
    'albums.photos.peopleOptions.adults': 'केवल वयस्क',
    'albums.photos.peopleOptions.minors': 'उनमें एक बच्चा भी',
    'albums.photos.peopleOptions.none': 'कोई नहीं',
    'albums.photos.plural': 'एल्बम फ़ोटो',
    'albums.photos.review': 'समीक्षा',
    'albums.photos.reviewAt': 'समीक्षा का समय',
    'albums.photos.reviewBy': 'समीक्षक',
    'albums.photos.reviewNote': 'टिप्पणी',
    'albums.photos.reviewStatus': 'स्थिति',
    'albums.photos.reviewStatuses.approved': 'स्वीकृत',
    'albums.photos.reviewStatuses.pending': 'समीक्षा की प्रतीक्षा में',
    'albums.photos.reviewStatuses.withheld': 'रोकी गई',
    'albums.photos.singular': 'एल्बम फ़ोटो',
    'albums.photos.tagsDescription':
      'यह फ़ोटो किस बारे में है, जहाँ यह अपने एल्बम से अलग हो।',
    'albums.photos.uploadedBy': 'किसने जोड़ी',
    'albums.photosDescription':
      'एल्बम की फ़ोटो, उसी क्रम में जिसमें वे दिखती हैं। क्रम बदलने के लिए खींचें।',
    'albums.plural': 'एल्बम',
    'albums.singular': 'एल्बम',
    'albums.title': 'शीर्षक',
    'albums.wallUnknown': '“{{value}}” नाम का कोई समूह उपलब्ध नहीं है।',
    'albums.access.member': 'साइन इन किया हुआ कोई भी',
    'albums.access.public': 'सभी',
    'kinds.building': 'इमारत',
    'kinds.campus': 'परिसर',
    'kinds.city': 'शहर',
    'kinds.hall': 'हॉल',
    'kinds.room': 'कमरा',
    'kinds.shop': 'दुकान',
    'kinds.town': 'कस्बा',
    postKind: 'प्रकार',
    postKindDescription:
      'यह किस तरह का लेखन है। इसी से तय होता है कि पोस्ट कहाँ सूचीबद्ध होती है और किस पते पर खुलती है।',
    'postKinds.announcement': 'घोषणा',
    'postKinds.announcementDescription':
      'संस्था की ख़बरें, /announcements के अंतर्गत सूचीबद्ध।',
    'postKinds.article': 'लेख',
    'postKinds.articleDescription': 'कोई लेख, /articles के अंतर्गत सूचीबद्ध।',
    'postKinds.report': 'रिपोर्ट',
    'postKinds.reportDescription':
      'किसी कार्यक्रम में क्या हुआ, /reports के अंतर्गत और कार्यक्रम के पृष्ठ पर सूचीबद्ध।',
    postKindUnknown: '“{{kind}}” नाम का कोई प्रकार उपलब्ध नहीं है।',
    postPath: 'पता',
    postPathDescription:
      'साइट पर पोस्ट का पता, उसके प्रकार और स्लग से बना। इनमें से किसी को भी बदलने पर यह बदल जाता है, और पुराना पता रीडायरेक्ट होता है।',
    'blocks.bannerError': 'त्रुटि',
    'blocks.bannerInfo': 'जानकारी',
    'blocks.bannerSuccess': 'सफलता',
    'blocks.bannerWarning': 'चेतावनी',
    'blocks.callToAction': 'कॉल टू एक्शन',
    'blocks.callsToAction': 'कॉल टू एक्शन',
    'blocks.codeCss': 'CSS',
    'blocks.codeJavascript': 'Javascript',
    'blocks.codeTypescript': 'Typescript',
    'blocks.form': 'फ़ॉर्म ब्लॉक',
    'blocks.formEnableIntro': 'परिचय सामग्री चालू करें',
    'blocks.formIntro': 'परिचय सामग्री',
    'blocks.forms': 'फ़ॉर्म ब्लॉक',
    'blocks.promoCard': 'प्रोमो कार्ड',
    'blocks.promoCards': 'प्रोमो कार्ड',
    'blocks.promoEyebrowDescription':
      'शीर्षक के ऊपर छोटा लेबल — “नया”, “इस महीने”। वैकल्पिक।',
    'blocks.promoImageDescription':
      'वैकल्पिक। चौड़ी क्रॉप सबसे अच्छी रहती है — कार्ड संकरा है और लंबी क्रॉप टेक्स्ट को पैनल से बाहर धकेल देती है।',
    'blocks.document': 'दस्तावेज़',
    'blocks.documentDate': 'तारीख़',
    'blocks.documentLabel': 'लेबल',
    'blocks.documentList': 'दस्तावेज़',
    'blocks.documentLists': 'दस्तावेज़ सूचियाँ',
    'blocks.documents': 'दस्तावेज़',
    'blocks.documentsHeading': 'शीर्षक',
    'blocks.galleries': 'गैलरी',
    'blocks.gallery': 'गैलरी',
    'blocks.galleryCaption': 'कैप्शन',
    'blocks.galleryCaptionDescription': 'चित्र के नीचे एक पंक्ति। वैकल्पिक।',
    'blocks.galleryColumns': 'कॉलम',
    'blocks.galleryColumnsDescription':
      'पूरी चौड़ाई पर एक पंक्ति में कितने; फ़ोन पर हमेशा एक।',
    'blocks.galleryPicture': 'चित्र',
    'blocks.galleryPictures': 'चित्र',
    'blocks.quote': 'उद्धरण',
    'blocks.quoteAttribution': 'श्रेय',
    'blocks.quoteAttributionDescription':
      'ऐसे स्रोत के लिए जो व्यक्ति नहीं है या जिसका कोई रिकॉर्ड नहीं: कोई रिपोर्ट, कोई समिति। दोनों दिए होने पर व्यक्ति के साथ दिखाया जाता है।',
    'blocks.quoteCite': 'स्रोत का पता',
    'blocks.quoteRecord': 'एक जाँचा हुआ उद्धरण',
    'blocks.quoteRecordDescription':
      'रिकॉर्ड से एक उद्धरण, अपने मूल और स्रोत के साथ। इसके बजाय यहाँ कोई कथन लिखने के लिए इसे खाली छोड़ें।',
    'blocks.quoteCiteDescription': 'शब्द जहाँ से हैं उसका पता, अगर वह कहीं ऑनलाइन है।',
    'blocks.quoteSource': 'किसने कहा',
    'blocks.quoteSourceDescription':
      'एक जीवनी; नाम वहीं लिंक होता है जहाँ रिकॉर्ड बताता है।',
    'blocks.quoteText': 'शब्द',
    'blocks.quotes': 'उद्धरण',
    'blocks.personFacts': 'व्यक्ति के तथ्य',
    'blocks.personFactsBiography': 'किसके',
    'blocks.personFactsBiographyDescription':
      'वह जीवनी जिससे तथ्य लिए जाते हैं: पोर्ट्रेट, नाम, तारीख़ें, भूमिका और कार्यकाल।',
    'blocks.personFactsPlural': 'लोगों के तथ्य',
    'blocks.video': 'वीडियो',
    'blocks.videoPoster': 'पोस्टर',
    'blocks.videoPosterDescription':
      'जब तक आगंतुक वीडियो नहीं चलाता, उसकी जगह यह दिखता है। इसके बिना, एक सादा कंट्रोल।',
    'blocks.videoTitle': 'शीर्षक',
    'blocks.videoTitleDescription':
      'कंट्रोल बताता है कि वीडियो क्या है; स्क्रीन रीडर इसे पढ़कर सुनाता है।',
    'blocks.videoUnknown': 'केवल YouTube या Vimeo का पता दिखाया जा सकता है।',
    'blocks.videoUrl': 'वीडियो का पता',
    'blocks.videoUrlDescription':
      'YouTube या Vimeo का पता। आगंतुक के चलाने तक प्लेयर का कुछ भी लोड नहीं होता, और तब भी प्लेयर के बिना-ट्रैकिंग वाले पते से।',
    'blocks.videos': 'वीडियो',
    'panelPreset.description':
      'पैनल की बनावट। जो भी चुना जाए, कॉलम, पंक्तियाँ, कॉल टू एक्शन और विजेट का आकार वही रहता है।',
    'panelPreset.groups': 'यह लेआउट {{count}} कॉलम लेता है।',
    'panelPreset.items': 'यह लेआउट एक कॉलम में {{count}} पंक्तियाँ लेता है।',
    'panelPreset.label': 'लेआउट',
    'panelPreset.noWidget':
      'इस लेआउट में विजेट की जगह नहीं है; “लिंक + फ़ीचर” चुनें या इसे हटाएँ।',
    'panelPreset.unknown': '“{{layout}}” नाम का कोई लेआउट उपलब्ध नहीं है।',
    'panelPreset.widgetRequired': 'इस लेआउट में कॉलम के साथ एक विजेट चाहिए।',
    'panelPresets.described': 'विवरण सहित लिंक',
    'panelPresets.describedDescription':
      'आइकन, शीर्षक और एक पंक्ति वाली पंक्तियों के अधिकतम चार कॉलम।',
    'panelPresets.feature': 'लिंक + फ़ीचर',
    'panelPresets.featureDescription':
      'अधिकतम चार कॉलम और उनके साथ ठीक एक विजेट।',
    'panelPresets.links': 'लिंक',
    'panelPresets.linksDescription': 'लिंक के एक से तीन सादे कॉलम।',
    'panelPresets.tiles': 'टाइलें',
    'panelPresets.tilesDescription':
      'एक पंक्ति में दो से चार बड़ी टाइलें, हर एक में चित्र या आइकन।',
    'listing.block': 'सूची',
    'listing.blocks': 'सूचियाँ',
    'listing.collection': 'कलेक्शन',
    'listing.collectionRequired': 'सूची के लिए कोई कलेक्शन चुनें।',
    'listing.filters.albumTags': 'एल्बम के टैग',
    'listing.filters.beneath': 'किस पृष्ठ के नीचे',
    'listing.filters.inside': 'किसके अंदर',
    'listing.filters.tags': 'टैग',
    'listing.from': 'से',
    'listing.thisMonth': 'इस महीने, किसी भी साल',
    'listing.thisMonthDescription':
      'किसी भी साल के मौजूदा महीने में जो हुआ: वर्षगाँठें। जिस तारीख़ का केवल साल ज्ञात है, वह इसमें कभी नहीं आती।',
    'listing.thisMonthNotDated':
      'केवल वही कलेक्शन इस महीने तक सीमित किया जा सकता है जिसकी तारीख़ें अपनी सटीकता रखती हैं।',
    'listing.intro': 'परिचय',
    'listing.limit': 'कितने',
    'listing.limitNotTaken': 'यह रूप {{counts}} आइटम दिखाता है।',
    'listing.notListable': 'कुछ भी “{{collection}}” की सूची नहीं बनाता।',
    'listing.selection': 'चयन',
    'listing.selectionDescription':
      'हाथ से चुने हुए, इसी क्रम में। जो दस्तावेज़ अभी कोई नहीं पढ़ सकता, वह पृष्ठ बनते समय छोड़ दिया जाता है।',
    'listing.sort': 'क्रम',
    'listing.sorts.default': 'जैसे कलेक्शन उन्हें क्रम देता है',
    'listing.sorts.newest': 'नए पहले',
    'listing.sorts.oldest': 'पुराने पहले',
    'listing.sorts.title': 'शीर्षक के अनुसार',
    'listing.source': 'दिखाएँ',
    'listing.sources.children': 'इस पृष्ठ के नीचे के पृष्ठ',
    'listing.sources.collection': 'एक कलेक्शन',
    'listing.sources.selection': 'एक चयन',
    'listing.until': 'तक',
    'listing.variant': 'रूप',
    'listing.variantDescription': 'खाली छोड़ने पर व्यू का डिफ़ॉल्ट रूप लिया जाता है।',
    'listing.variantUnknown': '“{{variant}}” नाम का कोई रूप {{view}} नहीं बनाता।',
    'listing.view': 'व्यू',
    'listing.viewNotFed':
      '{{view}} में {{collection}} नहीं दिखाया जा सकता: उसके आइटम में वह नहीं है जो व्यू को चाहिए।',
    'listing.viewRequired': 'कोई व्यू चुनें।',
    'listing.viewUndrawn': 'अभी कुछ भी {{view}} नहीं बनाता।',
    'listing.views.calendar': 'कैलेंडर',
    'listing.views.cards': 'कार्ड',
    'listing.views.carousel': 'कैरसेल',
    'listing.views.gallery': 'गैलरी',
    'listing.views.list': 'सूची',
    'listing.views.map': 'मानचित्र',
    'listing.views.schedule': 'कार्यक्रम-सूची',
    'listing.views.timeline': 'समयरेखा',
    'listing.variants.agenda': 'एजेंडा',
    'listing.variants.default': 'डिफ़ॉल्ट',
    'listing.variants.month': 'महीने का ग्रिड, फ़ोन पर एजेंडा के साथ',
    'footer.navigation': 'नेविगेशन',
    'footer.social': 'सोशल',
    'footer.utility': 'उपयोगी लिंक',
    'header.ctaFilled': 'भरा हुआ',
    'header.ctaFilledDescription':
      'मुख्य कार्रवाई के लिए भरा हुआ। दो CTA हों तो केवल एक को भरा हुआ बनाएँ — आपस में होड़ करते दो भरे हुए बटन से अक्सर दोनों पर क्लिक घट जाते हैं।',
    'header.ctaOutline': 'आउटलाइन',
    'header.ctasDescription':
      'बार की दाईं ओर प्रमुख बटन। अधिकतम दो — तीसरा बटन प्रमुख नहीं रहता, मेनू बनने लगता है।',
    'header.groupHeadingDescription':
      'कॉलम का शीर्षक। वैकल्पिक — बिना लेबल वाले कॉलम के लिए खाली छोड़ें।',
    'header.groupsDescription': 'बिना ड्रॉपडाउन वाले सादे लिंक के लिए समूह खाली छोड़ें।',
    'header.iconDescription': 'वैकल्पिक। नीचे अपलोड किया गया आइकन इसकी जगह लेता है।',
    'header.iconUploadDescription':
      'वैकल्पिक। ऊपर वाले आइकन की जगह लेता है — किसी प्रतीक-चिह्न या लोगो के लिए।',
    'header.itemDescriptionDescription':
      'एक पंक्ति। इसी से मेगा मेनू लंबी सूची के बजाय उपयोगी बनता है — क्लिक करने से पहले ही यह बताती है कि वहाँ क्या मिलेगा।',
    'header.labelDescription': 'नेविगेशन बार पर दिखने वाला टेक्स्ट।',
    'header.linkDescription':
      'वैकल्पिक। ऐसे सेक्शन के लिए खाली छोड़ें जो केवल पैनल खोलता है और जिसका अपना कोई पृष्ठ नहीं है।',
    'header.noticeDismissibleDescription':
      'आगंतुक को इसे बंद करने दें। बंद करना हर ब्राउज़र में इस सूचना और इसके टेक्स्ट के साथ याद रखा जाता है, इसलिए संदेश संपादित करने पर यह सबको फिर से दिखती है।',
    'header.noticeInfo': 'जानकारी',
    'header.noticeToneDescription':
      'ख़बर के लिए जानकारी, बंदी या सुरक्षा की सूचना के लिए महत्वपूर्ण। महत्वपूर्ण जान-बूझकर सादा रखा गया है, सफ़ेद पर लाल नहीं — कंट्रास्ट पर डिज़ाइन सिस्टम के नोट्स देखें।',
    'header.noticeUrgent': 'महत्वपूर्ण',
    'header.noticesDescription':
      'हेडर के ऊपर की पट्टियाँ, इसी क्रम में एक के नीचे एक। क्रम बदलने के लिए खींचें — पहली पंक्ति सबसे ऊपर दिखती है। किसी बंदी, अपील या कार्यक्रम के लिए; स्थायी सामग्री के लिए नहीं, जो पृष्ठ पर होनी चाहिए।',
    'header.panelHeadingDescription': 'पैनल के अंदर वैकल्पिक शीर्षक।',
    'header.panelIntroDescription': 'वैकल्पिक। सेक्शन का परिचय देने वाले एक-दो वाक्य।',
    'header.widgetDescription':
      'कॉलम के साथ: एक प्रोमो कार्ड, या हमेशा ताज़ा रहने वाली सूची — अगला कार्यक्रम, नया अंक। लेआउट बताता है कि पैनल में विजेट की जगह है या नहीं।',
    'hero.highImpact': 'उच्च प्रभाव',
    'hero.lowImpact': 'कम प्रभाव',
    'hero.mediaDescription':
      'चित्र या वीडियो। वीडियो बिना आवाज़ के लूप में चलता है, रोकने के कंट्रोल के साथ, और कम मोशन पसंद करने वाले आगंतुकों के लिए उसकी जगह नीचे का पोस्टर दिखता है।',
    'hero.mediumImpact': 'मध्यम प्रभाव',
    'hero.none': 'कोई नहीं',
    'hero.posterDescription':
      'केवल तब उपयोग होता है जब ऊपर की पृष्ठभूमि वीडियो हो। प्लेबैक शुरू होने से पहले दिखता है, कम मोशन में वीडियो की जगह दिखता है, संकरी स्क्रीन और सीमित डेटा वाले कनेक्शन पर वीडियो के बजाय पूरी तरह यही दिखता है, और टेक्स्ट के कंट्रास्ट स्क्रिम का आकार तय करने के लिए मापा जाता है — बिना पोस्टर वाली वीडियो पृष्ठभूमि में भारी स्क्रिम लगता है और फ़ोन पर कुछ भी नहीं दिखता।',
    'hero.tab': 'हीरो',
    'hero.type': 'प्रकार',
    'legal.collectionDescription':
      'उपयोग की शर्तें, गोपनीयता और कुकी नीतियाँ। सार बदलने पर संस्करण बढ़ाएँ - इसी से दोबारा स्वीकृति माँगी जाती है।',
    'legal.effectiveDescription': 'वह तारीख़ जिससे यह संस्करण लागू होता है।',
    'legal.slugCharacters': 'केवल छोटे अक्षर, अंक और हाइफ़न इस्तेमाल करें।',
    'legal.slugOneSegment':
      'पथ का केवल आख़िरी हिस्सा लिखें — “terms”, “/en/legal/terms” नहीं। भाषा और /legal/ उपसर्ग अपने आप जुड़ जाते हैं।',
    'legal.slugRequired': 'स्लग ज़रूरी है।',
    'legal.slugSpaced': 'स्लग की शुरुआत या अंत में खाली जगह नहीं हो सकती।',
    'legal.typeTaken':
      '“{{value}}” दस्तावेज़ पहले से मौजूद है। उसी को संपादित करें, या एक और दस्तावेज़ के लिए “अन्य” चुनें।',
    'legal.kindCookies': 'कुकी नीति',
    'legal.kindDescription':
      'यह किस तरह का दस्तावेज़ है। `terms` ख़ास है: यही वह दस्तावेज़ है जिसे उपयोगकर्ता साइन अप के समय स्वीकार करते हैं। केवल “अन्य” एक से ज़्यादा बार इस्तेमाल हो सकता है।',
    'legal.kindOther': 'अन्य',
    'legal.kindPrivacy': 'गोपनीयता नीति',
    'legal.kindTerms': 'उपयोग की शर्तें',
    'legal.slugDescription':
      'एक शब्द लिखें: जैसे privacy — कोई स्लैश नहीं। साइट इसी से पूरा पता बनाती है, इसलिए यह अंग्रेज़ी में /en/legal/privacy बनता है और हर दूसरी भाषा में भी यही पाथ। प्रकाशित होने के बाद इसे बदलने से बचें: बाहरी सेवाएँ यहाँ लिंक करती हैं।',
    'legal.versionDescription':
      'केवल सार बदलने पर ही बढ़ाएँ। उपयोग की शर्तों के लिए इससे हर उपयोगकर्ता से दोबारा स्वीकृति माँगी जाती है, इसलिए टाइपो ठीक करने पर इसे न छुएँ।',
    'legal.featureDescription':
      'यह टैग जिस अंश को शुरू करता है, वह अंश जिस फ़ीचर के बारे में है। जाँच इन्हीं टैग से पढ़ती है कि हर भाषा का टेक्स्ट क्या कवर करता है; पृष्ठ पर इसके लिए कुछ नहीं छपता।',
    'legal.featureLabel': 'कवर करता है',
    'legal.featureLabels': 'फ़ीचर टैग',
    'legal.group': 'कानूनी दस्तावेज़',
    'legal.placeholderLabel': 'प्लेसहोल्डर',
    'legal.placeholderLabels': 'प्लेसहोल्डर',
    'legal.placeholderNoteDescription':
      'यह टेक्स्ट संस्था का अपना बनने से पहले क्या करना बाकी है। जिस दस्तावेज़ में प्लेसहोल्डर हो, वह प्रकाशित नहीं होता: टेक्स्ट पूरा होने पर इसे हटा दें।',
    'legal.publishRefused': 'प्रकाशित करने से पहले इसे पूरा करें। {{reasons}}',
    'legal.valueNameDescription':
      'ऐसा नाम जो प्लेटफ़ॉर्म तय करता है (दस्तावेज़ हर बार सहेजे जाने पर वह इसका मान भरता है, जैसे accountRecoveryDays), या साइट का अपना कोई नाम (जैसे postalAddress)।',
    'legal.valueDescription':
      'टेक्स्ट क्या बताता है। प्लेटफ़ॉर्म जो नाम तय करता है, उसका मान दस्तावेज़ सहेजने पर भरा जाता है; साइट के अपने नाम का मान यहाँ, इसी भाषा में लिखें। खाली या [कोष्ठक] में होने पर यह दस्तावेज़ को प्रकाशित होने से रोकता है।',
    'legal.check.checking': 'जाँच हो रही है…',
    'legal.check.couldNotCheck': 'अभी जाँच नहीं हो सकी।',
    'legal.check.dropped': 'कवर है, पर अब बंद है: {{features}}।',
    'legal.check.heading': 'कॉन्फ़िगरेशन से मिलान',
    'legal.check.moved':
      '{{label}}: इसमें {{stated}} लिखा है; कॉन्फ़िगरेशन अब {{now}} कहता है।',
    'legal.check.movedGone':
      '{{label}}: इसमें {{stated}} लिखा है; यह सेटिंग अब लागू नहीं होती।',
    'legal.check.placeholder':
      'इसमें अब भी एक प्लेसहोल्डर है{{where}}: टेक्स्ट संस्था का अपना होने पर इसे हटा दें।',
    'legal.check.readyToPublish':
      'इसे प्रकाशित होने से कुछ नहीं रोकता, और जो चालू है यह उसे कवर करता है।',
    'legal.check.refreshed':
      'एक ड्राफ़्ट में कॉन्फ़िगरेशन के मान लिखे गए हैं: उसे पढ़ें और प्रकाशित करें।',
    'legal.check.uncovered': 'चालू है, पर कवर नहीं: {{features}}।',
    'legal.check.unfilled': 'अभी भरने बाकी मान{{where}}: {{names}}।',
    'legal.check.upToDate':
      'इसमें वही लिखा है जो कॉन्फ़िगरेशन तय करता है, और जो चालू है यह उसे कवर करता है।',
    'legal.nudges.none': 'अभी तक कोई नहीं है।',
    'legal.nudges.publishCookies': 'कुकी नीति प्रकाशित करें',
    'legal.nudges.publishOther': '“{{title}}” प्रकाशित करें',
    'legal.nudges.publishPrivacy': 'गोपनीयता नीति प्रकाशित करें',
    'legal.nudges.publishTerms': 'उपयोग की शर्तें प्रकाशित करें',
    'link.appearanceDefault': 'डिफ़ॉल्ट',
    'link.appearanceDescription': 'चुनें कि लिंक कैसे दिखे।',
    'link.appearanceOutline': 'आउटलाइन',
    'link.customUrl': 'कस्टम URL',
    'link.document': 'लिंक करने के लिए दस्तावेज़',
    'link.internal': 'आंतरिक लिंक',
    'link.label': 'लेबल',
    'link.newTab': 'नए टैब में खोलें',
    'link.optionalDescription': 'यह लिंक पूरी तरह छोड़ने के लिए हर फ़ील्ड खाली छोड़ें।',
    'link.titleDescription': 'लिंक का सारांश, जो टूलटिप के रूप में दिखेगा',
    'link.url': 'URL',
    'panel.poster.alreadySet': 'पोस्टर पहले से सेट है। इसे बदलना हो तो पहले इसे हटाएँ।',
    'panel.poster.alt': 'वीडियो पृष्ठभूमि का स्थिर फ़्रेम',
    'panel.poster.couldNotLoad': 'वीडियो का रिकॉर्ड लोड नहीं हो सका।',
    'panel.poster.couldNotSave': 'पोस्टर मीडिया लाइब्रेरी में सहेजा नहीं जा सका।',
    'panel.poster.frameNotDecoded': 'वीडियो यहाँ डिकोड नहीं हो सका।',
    'panel.poster.frameNotEncoded': 'फ़्रेम एन्कोड नहीं हो सका।',
    'panel.poster.generate': 'वीडियो से पोस्टर बनाएँ',
    'panel.poster.generated': 'पोस्टर बन गया। इसे रखने के लिए पृष्ठ सहेजें।',
    'panel.poster.generating': 'बन रहा है…',
    'panel.poster.loading': 'वीडियो लोड हो रहा है…',
    'panel.poster.noCanvas': 'इस ब्राउज़र ने कैनवास नहीं दिया।',
    'panel.poster.noFile': 'उस मीडिया आइटम में कोई फ़ाइल नहीं है।',
    'panel.poster.noId': 'पोस्टर अपलोड हुआ, पर कोई आईडी नहीं लौटी।',
    'panel.poster.notVideo': 'ऊपर की पृष्ठभूमि वीडियो नहीं है।',
    'panel.poster.pickVideo': 'पहले ऊपर कोई वीडियो पृष्ठभूमि चुनें।',
    'panel.poster.uploading': 'पोस्टर अपलोड हो रहा है…',
    'panel.poster.wentWrong': 'कुछ गड़बड़ हो गई।',
    'panel.rows.callToAction': 'कॉल टू एक्शन',
    'panel.rows.columns': ' ({{count}} कॉलम)',
    'panel.rows.filled': 'भरा हुआ',
    'panel.rows.navItem': 'नेविगेशन आइटम',
    'panel.rows.notice': 'सूचना',
    'panel.rows.outline': 'आउटलाइन',
    'panel.rows.plainLink': ' (सादा लिंक)',
    'panel.rows.rowItem': 'पंक्ति आइटम',
    'panel.rows.urgentNotice': 'महत्वपूर्ण सूचना',
    'formAnswers.answerDescription':
      'यह विकल्प चुनते ही दिखाया जाता है: ऐसे सवाल का जवाब पहले से कहाँ है, एक वाक्य में। आगंतुक फिर भी लिख सकता है।',
    'formAnswers.answerLinkLabelDescription':
      'लिंक के शब्द, जैसे “दुकान देखें”। खाली होने पर: “पेज खोलें”।',
    'formAnswers.suggestPagesDescription':
      'जब आगंतुक लंबा जवाब लिख रहा हो, उसके लिखे शब्दों के आधार पर साइट के ऐसे अधिकतम तीन पृष्ठ सुझाएँ जो शायद पहले से उसका जवाब देते हों। शब्द खोजे जाते हैं, रखे नहीं जाते; फ़ॉर्म हमेशा की तरह भेजा जाता है।',
    'formAnswers.answerUrlDescription':
      'जवाब देने वाला पृष्ठ, साइट पाथ (/store) या पूरे पते के रूप में। पाथ आगंतुक की भाषा में खुलता है।',
    'formRoutes.deleteRefused':
      'इस फ़ॉर्म की प्रविष्टियाँ ({{count}}) हैं, जो इसके बिना रखी नहीं जा सकतीं। पहले उन्हें हटाएँ, या फ़ॉर्म रखें और उसे उसके पेजों से हटा दें।',
    'formRoutes.equalsDescription':
      'वह जवाब जो इसे यहाँ भेजता है: किसी विकल्प का मान, जैसा फ़ील्ड उसे रखता है।',
    'formRoutes.fieldDescription':
      'उस फ़ील्ड का नाम जिसका जवाब तय करता है। खाली होने पर: हर सबमिशन।',
    'formRoutes.keepForDescription':
      'सबमिशन हटाए जाने से पहले कितने समय तक रखा जाता है: इसमें एक नाम, एक पता और आगंतुक का लिखा हुआ होता है। दिन में एक बार जाँचा जाता है।',
    'formRoutes.keepFor180': '180 दिन',
    'formRoutes.keepFor30': '30 दिन',
    'formRoutes.keepFor365': 'एक साल',
    'formRoutes.keepFor730': 'दो साल',
    'formRoutes.keepFor90': '90 दिन',
    'formRoutes.keepForForever': 'हमेशा',
    'formRoutes.localeDescription':
      'उस पृष्ठ की भाषा जहाँ से फ़ॉर्म भेजा गया; पावती इसी भाषा में लिखी जाती है।',
    'formRoutes.routesDescription':
      'फ़ॉर्म भेजे जाने पर स्टाफ़ में किसे लिखा जाता है, आगंतुक ने जो चुना उसके अनुसार। मेल खाने वाला हर रूट इस्तेमाल होता है; बिना फ़ील्ड वाला रूट हर सबमिशन से मेल खाता है। आगंतुक की अपनी पावती ऊपर के ईमेल में से एक है, जो उनके दिए पते पर भेजी जाती है।',
    'formRoutes.toDescription': 'सूचना कहाँ जाती है।',
    'pages.pathDescription':
      'साइट पर पृष्ठ का पता, उसके पैरेंट के और उसके अपने स्लग से बना। पृष्ठ को दूसरी जगह ले जाने या उसका नाम बदलने पर यह बदल जाता है, और नीचे के पृष्ठ भी साथ बदलते हैं।',
    'pages.slugDescription':
      'पृष्ठ के पते का आख़िरी हिस्सा। खाली छोड़ने पर शीर्षक से बनता है; एक ही पैरेंट के नीचे के पृष्ठों में अद्वितीय।',
    'posts.authorsDescription':
      'यह पोस्ट कौन संपादित कर सकता है। यह बायलाइन नहीं है: पाठक नीचे की जीवनियाँ देखते हैं।',
    'posts.bylineDescription': 'पोस्ट किनके नाम के साथ दिखती है।',
    'posts.printedByline': 'बिना जीवनी के नाम',
    'posts.printedBylineDescription':
      'जिस लेखक की कोई जीवनी नहीं है, उसका नाम जैसा दिखाया जाए; ऊपर दी गई जीवनियों के बाद।',
    'redirects.byHand': 'हाथ से बनाया गया',
    'redirects.byMove': 'पृष्ठ की जगह बदलने से बना',
    'redirects.fromDescription':
      'वह पाथ जिस पर आगंतुक आते हैं, भाषा के बिना: /visit, न कि /en/visit। यह हर भाषा में लागू होता है।',
    'redirects.originDescription':
      'हाथ से बनाया गया, या पृष्ठ की जगह बदलने पर प्लेटफ़ॉर्म ने बनाया। प्लेटफ़ॉर्म का बनाया नियम पृष्ठ के वापस आने या पता किसी और के लेने पर अपने-आप हट जाता है; इसे बदलें, तो यह आपका हो जाता है और बना रहता है।',
    'search.authors': 'लेखकों के नाम',
    'search.authorsDescription':
      'लेखकों के नाम सादे टेक्स्ट में, “X का लेख” खोजने के लिए। सिंक होने पर बनता है।',
    'search.body': 'मुख्य टेक्स्ट',
    'search.bodyDescription':
      'दस्तावेज़ के मुख्य भाग का सादा टेक्स्ट, सामग्री के अंदर खोजने के लिए। सिंक होने पर बनता है - यहाँ संपादित करने से कुछ नहीं बदलता और यह फिर से लिख दिया जाएगा।',
    'search.collectionDescription':
      'अपने-आप बना खोज इंडेक्स। पंक्तियाँ सिंक हुक लिखते हैं - यहाँ किसी को संपादित करने से कुछ नहीं बदलता और स्रोत दस्तावेज़ के अगली बार सहेजे जाने पर वह फिर से लिख दी जाती है। कौन-से कलेक्शन इंडेक्स होते हैं, यह बदलने के बाद Reindex बटन इस्तेमाल करें।',
    'search.description': 'विवरण',
    'search.image': 'छवि',
    'search.tags': 'टैग',
    'search.title': 'शीर्षक',
    'search.wallDescription':
      'स्रोत दस्तावेज़ की पहुँच-सीमा, अगर हो; खाली का मतलब सभी के लिए। सिंक होने पर कॉपी होती है।',
    'tabs.content': 'सामग्री',
    'tabs.meta': 'मेटा',
    'widths.full': 'पूरा',
    'widths.half': 'आधा',
    'widths.oneQuarter': 'एक-चौथाई',
    'widths.oneThird': 'एक-तिहाई',
    'widths.threeQuarters': 'तीन-चौथाई',
    'widths.twoThirds': 'दो-तिहाई',
  },
}

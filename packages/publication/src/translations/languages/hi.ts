import type { PluginDefaultTranslationsObject } from '../types'

// shortcut: no `Language` and not in the map, since Payload's panel has no
// Hindi; it joins `../index.ts` when Payload's languages do.
/** The publication module's panel strings in Hindi, key for key with `en.ts`. */
export const hiTranslations: PluginDefaultTranslationsObject = {
  publication: {
    group: 'प्रकाशन',
    'access.copiedDescription': 'प्रकाशन से कॉपी किया गया; इसे वहीं बदलें।',
    'access.description':
      'यह प्रकाशन कौन पढ़ और डाउनलोड कर सकता है: सभी, साइन इन किया हुआ कोई भी, या प्रतिबंधित प्रकाशन के लिए वह जिसके पास `publication.readRestrictedPublications` है, जिसे साइट अपनी किसी भूमिका में शामिल करती है। प्रकाशन सँभालने वाले हमेशा पढ़ सकते हैं।',
    'access.member': 'साइन इन किया हुआ कोई भी',
    'access.public': 'सभी',
    'access.restricted':
      'प्रतिबंधित: जिसके पास publication.readRestrictedPublications है',
    printedByline: 'बिना जीवनी के नाम',
    printedBylineDescription:
      'जिस लेखक की कोई जीवनी नहीं है, उसका नाम जैसा छपे; ऊपर दी गई जीवनियों के बाद।',
    printedBylineName: 'नाम',
    kindUnknown: '“{{kind}}” नाम का कोई प्रकार उपलब्ध नहीं है।',
    'kinds.periodical': 'पत्रिका',
    'publications.authorsDescription':
      'पूरा प्रकाशन कौन संपादित कर सकता है। यह बायलाइन नहीं है: पाठक ऊपर की जीवनियाँ देखते हैं।',
    'publications.bylineDescription':
      'पूरा प्रकाशन किनके नाम से छपता है; प्रविष्टियाँ अपने नाम ख़ुद बताती हैं।',
    'publications.collectionDescription':
      'कोई अंक, पुस्तक, पाठ्यक्रम या रिपोर्ट, जो वेब पर प्रविष्टि-दर-प्रविष्टि पढ़ी जाती है, और प्रकाशित होने पर उसका ePub बनता है।',
    'publications.coverDescription':
      'लैंडिंग पृष्ठ पर और ePub कवर के रूप में दिखाया जाता है।',
    'publications.deleteRefused':
      'इस प्रकाशन की अभी भी फ़ाइलें ({{count}}) हैं, जो इसके बिना रखी नहीं जा सकतीं। पहले इसकी फ़ाइलें हटाएँ।',
    'publications.editionDescription':
      'संस्करण, जैसा पाठक उसे जानते हैं: “2026”, “वसंत 2026”।',
    'publications.epubStaleDescription':
      'ePub बनने के बाद किसी प्रविष्टि के बदलने पर सेट होता है; अगली बार बनने तक डाउनलोड रोक दिया जाता है।',
    'publications.originalDescription':
      'मुद्रित संस्करण, जो बने हुए ePub की जगह डाउनलोड के रूप में दिया जाता है।',
    'publications.provenanceAuthored': 'यहीं लिखा गया',
    'publications.provenanceDescription':
      'डिजिटाइज़ किया गया प्रकाशन अपनी मूल फ़ाइल को डाउनलोड के रूप में रखता है: मुद्रित संस्करण ही प्रूफ़ पढ़ा हुआ रूप है।',
    'publications.provenanceDigitized': 'मुद्रित संस्करण से डिजिटाइज़ किया गया',
    'publications.summaryDescription': 'लैंडिंग पृष्ठ पर संपादकीय परिचय।',
    'publications.tabDownload': 'डाउनलोड',
    'publications.tabPublication': 'प्रकाशन',
    'publications.volumeDescription': 'खंड या अंक संख्या, जैसी छपी है: “50”।',
    'entries.authorsDescription':
      'यह प्रविष्टि कौन संपादित कर सकता है। यह बायलाइन नहीं है: पाठक ऊपर की जीवनियाँ देखते हैं।',
    'entries.bylineDescription': 'प्रविष्टि किनके नाम से छपती है।',
    'entries.collectionDescription':
      'किसी प्रकाशन का लेख, अध्याय या पाठ। क्रम और नेस्टिंग से विषय-सूची तय होती है; कौन पढ़ सकता है, यह प्रकाशन तय करता है।',
    'entries.pageRangeDescription':
      'मुद्रित संस्करण के वे पृष्ठ जिनसे यह लिया गया, ताकि समीक्षक और पाठक इसे जाँच सकें: “12–15”।',
    'entries.partDescription': 'यह शृंखला का कौन-सा भाग है।',
    'entries.pathDescription': 'प्रकाशन के भीतर स्लग पाथ, पैरेंट प्रविष्टियों से बना।',
    'entries.provenanceAuthored': 'यहीं लिखा गया',
    'entries.provenanceExtracted': 'मुद्रित संस्करण से लिया गया',
    'entries.seriesDescription': 'वह फ़ीचर जिसका यह हिस्सा है, अगर हो।',
    'entries.slugDescription':
      'खाली छोड़ने पर शीर्षक से बनता है; प्रकाशन में एक ही पैरेंट के नीचे की प्रविष्टियों में अद्वितीय।',
    'entries.standfirstDescription': 'शीर्षक के नीचे की पंक्ति: लेख किस बारे में है।',
    'entries.tabAttribution': 'श्रेय',
    'entries.tabEntry': 'प्रविष्टि',
    'entries.tabProvenance': 'स्रोत',
    'series.collectionDescription':
      'ऐसा फ़ीचर जो कई अंकों या खंडों में चलता है, ताकि एक भाग पाने वाला पाठक बाकी भी पा सके।',
    'files.collectionDescription':
      'किसी प्रकाशन के डाउनलोड। बने हुए ePub प्लेटफ़ॉर्म लिखता है; मूल संस्करण यहाँ अपलोड किया जाता है और प्रकाशन पर उसका नाम दिया जाता है।',
    'files.contentHashDescription':
      'उन प्रविष्टियों का डाइजेस्ट जिनसे ePub बनाया गया।',
    'files.kindEpub': 'बना हुआ ePub',
    'files.kindOriginal': 'मूल संस्करण',
    'files.localeDescription': 'बने हुए ePub की भाषा।',
  },
}

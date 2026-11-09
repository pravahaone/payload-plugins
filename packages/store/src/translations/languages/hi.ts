import type { PluginDefaultTranslationsObject } from '../types'

// shortcut: no `Language` and not in the map, since Payload's panel has no
// Hindi; it joins `../index.ts` when Payload's languages do.
/** The store module's panel strings in Hindi, key for key with `en.ts`. */
export const hiTranslations: PluginDefaultTranslationsObject = {
  store: {
    group: 'Ecommerce',
    'weightUnits.g': 'ग्राम',
    'weightUnits.oz': 'औंस',
    'weight.description':
      '{{unit}} में। शिपिंग का मूल्य कार्ट के वज़न से तय होता है, इसलिए एक पुस्तिका और कई खंडों के सेट का शुल्क अलग होता है।',
    'weight.overridesDescription':
      '{{unit}} में। इस वेरिएंट के लिए उत्पाद का वज़न बदलता है; उत्पाद का वज़न लेने के लिए खाली छोड़ें।',
    'products.categoriesDescription': 'वह श्रेणी-क्रम जिसमें यह उत्पाद आता है।',
    'products.collectionsDescription':
      'लैंडिंग पेजों के लिए सीधे बिक्री समूह (जैसे “Gift Ideas”) - ऊपर की श्रेणियों से अलग।',
    'products.isBundle': 'यह उत्पाद एक बंडल है',
    'products.isBundleDescription':
      'इस उत्पाद को दूसरे उत्पादों से बनाने के लिए चालू करें (जैसे “Field Guides - Full Set” उसके 10 खंडों से, या “New Year Bundle” अलग-अलग वस्तुओं से)। शामिल उत्पाद अलग से सूचीबद्ध और ख़रीदने योग्य रहते हैं; बंडल ख़रीदने से उनका स्टॉक नहीं बदलता।',
    'products.bundleItem': 'बंडल की वस्तु',
    'products.bundleItems': 'बंडल की वस्तुएँ',
    'products.bundleItemsDescription': 'इस बंडल में शामिल उत्पाद, और हर एक कितना।',
    'variants.detailDescription':
      'इस वेरिएंट से जुड़ा वैकल्पिक विवरण (जैसे “बड़ा, उपहार बॉक्स सहित”) - खाली छोड़ने पर नहीं दिखता।',
    'images.onePrimary': 'केवल एक चित्र को प्राथमिक चिह्नित किया जा सकता है',
    'images.image': 'चित्र',
    'images.images': 'चित्र',
    'images.description':
      'अधिकतम एक चित्र को प्राथमिक चिह्नित करें - कोई चिह्नित न हो तो दुकान पहला चित्र लेती है।',
    'images.primary': 'प्राथमिक',
    'identifiers.identifier': 'पहचान संख्या',
    'identifiers.identifiers': 'पहचान संख्याएँ',
    'identifiers.description':
      'इस वस्तु की बाहरी पहचान संख्याएँ (ISBN, UPC, ASIN आदि)। जितनी लागू हों, सब जोड़ें।',
    'identifiers.labelDescription': 'केवल तब दिखता है जब प्रकार “अन्य” हो।',
    'identifiers.types.isbn': 'ISBN',
    'identifiers.types.upc': 'UPC',
    'identifiers.types.ean': 'EAN',
    'identifiers.types.asin': 'ASIN',
    'identifiers.types.gtin': 'GTIN',
    'identifiers.types.mpn': 'MPN',
    'identifiers.types.other': 'अन्य',
    'scanCode.valueDescription':
      'बारकोड/QR स्कैनर इस वस्तु के लिए क्या पढ़ता है - आमतौर पर ऊपर की पहचान संख्याओं में से एक, या कोई आंतरिक कोड। अगर यह वस्तु स्कैन करने के लिए नहीं है तो खाली छोड़ें।',
    'scanCode.formats.qr': 'QR कोड',
    'scanCode.formats.code128': 'बारकोड (Code 128)',
    'scanCode.formats.ean13': 'बारकोड (EAN-13)',
    'scanCode.formats.upcA': 'बारकोड (UPC-A)',
    'stock.locationStock': 'केंद्र का स्टॉक',
    'stock.stockByLocation': 'केंद्र के अनुसार स्टॉक',
    'stock.description':
      'पिकअप वाले हर केंद्र पर उपलब्ध स्टॉक। इस सूची में न दिया गया केंद्र यहाँ बिल्कुल ट्रैक नहीं होता - उसे वहाँ पिकअप के लिए अनुपलब्ध मानें, शून्य स्टॉक नहीं।',
    'productCollections.descriptionDescription':
      'इस संग्रह के लैंडिंग पेज के लिए छोटा परिचय - उत्पाद का अपना विवरण नहीं।',
    'productCollections.heroImageDescription':
      'इस संग्रह के लैंडिंग पेज के लिए वैकल्पिक बैनर चित्र।',
    'coupons.codeDescription':
      'जो ग्राहक टाइप करता है; अक्षर बड़े अक्षरों में सहेजे जाते हैं।',
    'coupons.activeDescription': 'इतिहास हटाए बिना कोड बंद करने के लिए अनटिक करें।',
    'coupons.kinds.percent': 'प्रतिशत छूट',
    'coupons.kinds.fixed': 'तय राशि की छूट',
    'coupons.valueDescription': 'एक प्रतिशत, या मुद्रा की सबसे छोटी इकाई में राशि।',
    'coupons.maxRedemptionsDescription':
      'कितने ऑर्डर यह कोड इस्तेमाल कर सकते हैं: एक बार के लिए 1, कोई संख्या, या बिना सीमा के लिए खाली।',
    'coupons.redemptionsDescription': 'ऑर्डर की पुष्टि होने पर गिना जाता है।',
    'coupons.validFromDescription': 'खाली: तुरंत मान्य।',
    'coupons.validUntilDescription': 'खाली: कभी समाप्त नहीं होता।',
    'coupons.customerDescription':
      'एक खाते के लिए स्थायी छूट: उस खाते के चेकआउट पर अपने आप लागू होती है और कोई और इसे दर्ज नहीं कर सकता। ऐसे कोड के लिए खाली छोड़ें जिसे कोई भी दर्ज कर सके।',
    'storeSettings.tier': 'मात्रा छूट स्तर',
    'storeSettings.tiers': 'मात्रा छूट स्तर',
    'storeSettings.tiersDescription':
      'ऑर्डर के आकार के अनुसार पूरी दुकान पर छूट: कार्ट का उप-योग जिस सबसे ऊँचे स्तर तक पहुँचता है, वह पूरे ऑर्डर पर एक बार लागू होता है। राशियाँ मुद्रा की सबसे छोटी इकाई में।',
    'storeSettings.thresholdDescription': 'वह उप-योग जिससे यह स्तर लागू होता है।',
    'storeSettings.rate': 'शिपिंग दर',
    'storeSettings.rates': 'शिपिंग दरें',
    'storeSettings.ratesDescription':
      'हर गंतव्य समूह की एक दर। जिस दर में कोई देश नहीं, वह बाकी हर जगह लागू होती है। कार्ट का वज़न श्रेणी चुनता है; आख़िरी श्रेणी से भारी कार्ट वहाँ नहीं भेजा जा सकता।',
    'storeSettings.rateLabelDescription':
      'ग्राहक को शिपिंग पंक्ति के रूप में दिखता है, जैसे “सामान्य डाक”।',
    'storeSettings.countriesDescription':
      'वे देश जिन पर यह दर लागू होती है। बाकी हर देश वाली दर के लिए खाली छोड़ें।',
    'storeSettings.freeAboveDescription':
      'छूट के बाद का उप-योग इस राशि तक पहुँचने पर शिपिंग मुफ़्त। मुफ़्त शिपिंग न देनी हो तो खाली छोड़ें।',
    'storeSettings.band': 'वज़न श्रेणी',
    'storeSettings.bands': 'वज़न श्रेणियाँ',
    'storeSettings.bandsDescription':
      'हर श्रेणी {{unit}} में वज़न की ऊपरी सीमा और एक तय राशि है।',
    'storeSettings.bandUpToDescription': 'इतने {{unit}} तक।',
    'storeSettings.taxRate': 'कर दर',
    'storeSettings.taxRates': 'कर दरें',
    'storeSettings.taxRatesDescription':
      'ऑर्डर के गंतव्य के अनुसार दर: पिकअप केंद्र का देश और क्षेत्र, या शिपिंग पते का। जिन गंतव्यों का मेल नहीं होता, उन पर 0% कर लगता है।',
    'storeSettings.regionDescription':
      'राज्य या प्रांत, जहाँ देश को इसकी ज़रूरत हो; पूरे देश के लिए खाली छोड़ें।',
    'fulfillment.methods.ship': 'पते पर भेजें',
    'fulfillment.methods.pickup': 'स्वयं आकर लें',
    'fulfillment.methodDescription':
      'यह ऑर्डर ग्राहक तक कैसे पहुँचता है, चेकआउट पर चुना गया: ऑर्डर के पते पर भेजा जाता है, या किसी केंद्र से लिया जाता है।',
    'fulfillment.pickupLocationDescription':
      'ग्राहक यह ऑर्डर कहाँ से लेगा। केवल वे केंद्र चुने जा सकते हैं जिन पर `offersPickup` चालू है।',
    'fulfillment.contactPhoneDescription':
      'इस ऑर्डर के बारे में ग्राहक से कैसे संपर्क करें। शिपमेंट के लिए ज़रूरी; पिकअप के लिए वैकल्पिक।',
    'fulfillment.groupDescription':
      'ऑर्डर सौंपे जाने या भेजे जाने पर स्टाफ़ दर्ज करता है। भेजा गया चिह्नित करने पर ग्राहक को ईमेल जाता है।',
    'fulfillment.statuses.pending': 'लंबित',
    'fulfillment.statuses.shipped': 'भेज दिया गया',
    'fulfillment.statuses.collected': 'ले लिया गया',
    'fulfillment.trackingReferenceDescription':
      'कूरियर का संदर्भ, यदि कोई हो; यह ईमेल में जाता है।',
    'fulfillment.statusAtDescription': 'स्थिति लंबित से बदलने पर दर्ज होता है।',
    'orders.customerEmailDescription':
      'जहाँ ऑर्डर की मेल भेजी जाती है, जब तक वह किसी खाते से न जुड़ा हो; तब खाते का अपना पता इस्तेमाल होता है।',
    'orders.customerNameDescription':
      'खरीदार का नाम, जिससे ऑर्डर की मेल उन्हें संबोधित करती है।',
    'orders.deviceTimezoneDescription':
      'उस ब्राउज़र का समय क्षेत्र जिससे ऑर्डर दिया गया, जिसमें मेल के समय पढ़े जाते हैं जब खरीदार का खाता कोई समय क्षेत्र नहीं बताता।',
    'orders.preferredLocaleDescription':
      'वह भाषा जिसमें ऑर्डर दिया गया, जिसमें मेल भेजी जाती है जब खरीदार का खाता कोई भाषा नहीं बताता।',
    'orders.shippingAddress': 'शिपिंग पता',
    'lines.description': 'क्या शुल्क लिया गया, पंक्ति-दर-पंक्ति, पुष्टि के समय के मूल्य पर।',
    'lines.couponDescription': 'वह कूपन जिसे कूपन पंक्ति ने भुनाया।',
    'lines.taxRateDescription': 'प्रतिशत।',
    'lines.weightDescription': '{{unit}}, जैसा भेजा गया।',
    'payment.statuses.due': 'देय — लेते समय भुगतान होगा',
    'payment.statuses.authorized': 'अधिकृत — राशि रोकी गई, अभी ली नहीं गई',
    'payment.statuses.paid': 'भुगतान हो गया',
    'payment.statuses.failed': 'विफल — राशि लेते समय रोक अस्वीकार हुई',
    'payment.statuses.released': 'छोड़ा गया — रोक रद्द की गई',
    'payment.statuses.refunded': 'धनवापसी हुई',
    'payment.description':
      'कार्ड पर रोकी गई राशि और ऑर्डर का भुगतान कैसे हुआ, जैसा ग्राहक देखता है। बाकी लेन-देन में है। राशि तब ली जाती है जब ऑर्डर भेजा गया या ले लिया गया चिह्नित हो, या छठे दिन चलने वाले काम से।',
    'payment.methodDescription':
      'प्लेटफ़ॉर्म की भुगतान तरीकों की एक ही सूची से: कार्ड (या उस पर चलने वाला वॉलेट), बैंक डेबिट, PayPal, नकद, चेक, Zelle या अन्य। तरीका वह साधन है जिससे भुगतान हुआ, प्रोसेसर कभी नहीं।',
    'payment.processorMethodDescription':
      'Stripe द्वारा लिए गए ऑर्डर के लिए, Stripe उस साधन को क्या कहता है (card, link, us_bank_account, cashapp)।',
    'payment.captureByDescription':
      'अगर किसी ने नहीं लिया, तो कब काम रोकी गई राशि ले लेता है।',
    'payment.payAgainByDescription':
      'अस्वीकार होने के बाद: तब तक भुगतान न हो तो ऑर्डर रद्द हो जाता है।',
    'payment.entriesDescription':
      'कार्ड प्रोसेसर के बाहर लिए गए भुगतान, लेते समय भुगतान वाले ऑर्डर के लिए: हर भुगतान की एक पंक्ति। कुल राशि पूरी होते ही ऑर्डर का भुगतान हो जाता है और उसे ले लिया गया चिह्नित किया जा सकता है।',
    'payment.reportDescription':
      'वह भुगतान जो ग्राहक के अनुसार उसने पहले ही Zelle या चेक से भेजा, जब तक वह बैंक की प्रतीक्षा में है। यह पैसा नहीं है: बैंक की पंक्ति आवंटित होने या भुगतान प्राप्त दर्ज होने पर ऑर्डर का भुगतान होता है।',
    'pickup.label': 'लेते समय भुगतान करें',
    'pickup.description': 'ऑर्डर लेते समय भुगतान: भुगतान ऑर्डर पर दर्ज हैं।',
    'users.cartDescription':
      'इस उपयोगकर्ता के कार्ट, प्लगइन के अपने `customer` संबंध के ज़रिए। केवल पढ़ने के लिए - कार्ट दुकान से सँभाले जाते हैं, यहाँ कभी संपादित नहीं होते।',
    'locations.offersPickupDescription':
      'ग्राहक दुकान के ऑर्डर भिजवाने के बजाय इस केंद्र से लेना चुन सकते हैं। इससे यह हर उत्पाद के स्टॉक और चेकआउट पर एक विकल्प बन जाता है।',
  },
}

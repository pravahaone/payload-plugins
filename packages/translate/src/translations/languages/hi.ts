import type { PluginDefaultTranslationsObject } from '../types'

// shortcut: no `Language` and not in the map, since Payload's panel has no
// Hindi; it joins `../index.ts` when Payload's languages do.
/** The translate module's panel strings in Hindi, key for key with `en.ts`. */
export const hiTranslations: PluginDefaultTranslationsObject = {
  translate: {
    sourceUpdatedAtDescription:
      'यह दस्तावेज़ डिफ़ॉल्ट भाषा में आख़िरी बार कब सहेजा गया। अपने-आप सेट होता है - संपादित नहीं किया जा सकता।',
    localeSyncedAtDescription:
      'यह भाषा आख़िरी बार कब सहेजी गई - किसी व्यक्ति के संपादन से या स्वचालित अनुवाद जॉब से। संभवतः पुराने पड़ चुके अनुवाद को चिह्नित करने के लिए इसकी तुलना sourceUpdatedAt से की जाती है। अपने-आप सेट होता है - संपादित नहीं किया जा सकता।',
    refresh: '{{source}} से फिर से अनुवाद करें',
    refreshCancel: 'रद्द करें',
    refreshConfirm: 'फिर से अनुवाद करें',
    refreshFailed:
      'अनुवाद का अनुरोध नहीं किया जा सका। फिर से कोशिश करें, या साइट चलाने वाले व्यक्ति से पूछें।',
    refreshLive:
      'इस दस्तावेज़ के ड्राफ़्ट नहीं होते: नया {{locale}} अनुवाद लिखे जाते ही मौजूदा अनुवाद की जगह ले लेता है। फिर से अनुवाद करें?',
    refreshQueuedDraft:
      'अनुरोध हो गया। {{locale}} अनुवाद का ड्राफ़्ट कुछ ही मिनटों में आ जाएगा: Versions में प्रकाशित अनुवाद से उसकी तुलना करें, फिर उसे प्रकाशित करें।',
    refreshQueuedLive:
      'अनुरोध हो गया। {{locale}} अनुवाद कुछ ही मिनटों में बदल दिया जाएगा।',
    needsReview:
      '⚠ समीक्षा ज़रूरी — इस भाषा के पिछले अनुवाद या संपादन के बाद {{source}} सामग्री बदल गई है।',
  },
}

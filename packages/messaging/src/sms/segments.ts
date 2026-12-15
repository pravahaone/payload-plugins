const GSM_BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?' +
  '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'

const GSM_EXTENSION = '\f^{}\\[~]|€'

const basic = new Set(GSM_BASIC)
const extension = new Set(GSM_EXTENSION)

type SmsEncoding = 'gsm7' | 'ucs2'

type SmsSegments = {
  encoding: SmsEncoding
  /** Septets for GSM-7, UTF-16 code units for UCS-2. */
  length: number
  segments: number
}

/**
 * Returns how many billed segments a text message is, and its encoding. A
 * message whose every character is in the GSM 03.38 alphabet is sent in
 * 7-bit encoding: 160 characters in one segment, 153 a segment once it is
 * split (a header takes the rest), and a character of the extension table
 * (`€`, `[`, `{`…) takes two. One character outside it, an accented `ó` or
 * a typographic apostrophe as much as any Devanagari, sends the whole
 * message as UCS-2: 70 UTF-16 code units in one segment, 67 a segment once
 * split.
 */
export const countSmsSegments = (text: string): SmsSegments => {
  const characters = [...text]
  const gsm = characters.every(
    (character) => basic.has(character) || extension.has(character),
  )
  if (gsm) {
    const length = characters.reduce(
      (sum, character) => sum + (extension.has(character) ? 2 : 1),
      0,
    )
    return {
      encoding: 'gsm7',
      length,
      segments: length <= 160 ? 1 : Math.ceil(length / 153),
    }
  }
  const length = text.length
  return {
    encoding: 'ucs2',
    length,
    segments: length <= 70 ? 1 : Math.ceil(length / 67),
  }
}

/**
 * Returns whether a letter's check leaves `codePoint` out: a control
 * character, which draws nothing, or one react-pdf drops before it picks a
 * font (the soft hyphen, a variation selector, a line or paragraph
 * separator, the word joiner).
 */
export const isSkippedCodePoint = (codePoint: number): boolean =>
  codePoint < 0x20 ||
  codePoint === 0xad ||
  (codePoint >= 0x180b && codePoint <= 0x180d) ||
  codePoint === 0x180f ||
  codePoint === 0x2028 ||
  codePoint === 0x2029 ||
  codePoint === 0x2060 ||
  (codePoint >= 0xfe00 && codePoint <= 0xfe0f) ||
  (codePoint >= 0xe0100 && codePoint <= 0xe01ef)

/** The symbologies the admin preview can draw. */
export const SCAN_CODE_FORMATS = ['qr', 'code128', 'ean13', 'upc-a'] as const
export type ScanCodeFormat = (typeof SCAN_CODE_FORMATS)[number]

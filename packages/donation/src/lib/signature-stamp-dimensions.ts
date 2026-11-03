/**
 * The pixel width of the signature stamp the server draws with `sharp`. The
 * size is in a file of its own because the PDF layout, which runs in the
 * browser, sizes the stamp's box by it and must not import `sharp`.
 */
export const STAMP_WIDTH = 480
export const STAMP_HEIGHT = 200

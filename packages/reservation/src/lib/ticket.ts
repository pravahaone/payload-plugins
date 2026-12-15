import { CHECK_IN_SEGMENT, EVENTS_SEGMENT } from './routes'

/**
 * Parses a ticket code, `RSV-<publicId>-<tag>`, into its parts, or `null`.
 * Whether this server issued it is checked on the server, by its tag against a
 * candidate registration.
 */
export const parseTicketCode = (
  code: string,
): null | { publicId: string; tag: string } => {
  const match = /^RSV-([0-9A-F]{16})-([0-9A-F]{10})$/.exec(
    code.trim().toUpperCase(),
  )
  return match ? { publicId: match[1]!, tag: match[2]! } : null
}

/**
 * Returns the ticket code in what a camera read from a QR code: the ticket's
 * URL, on any host and with or without a locale, or the bare code; else `null`.
 * The host is not checked here; the server accepts only a code it issued.
 */
export const parseScannedTicketCode = (text: string): null | string => {
  const read = text.trim()
  if (parseTicketCode(read)) return read.toUpperCase()
  let path: string
  try {
    path = new URL(read).pathname
  } catch {
    return null
  }
  const segments = path.split('/').filter(Boolean)
  const at = segments.lastIndexOf(CHECK_IN_SEGMENT)
  if (at < 1 || segments[at - 1] !== EVENTS_SEGMENT) return null
  if (segments.length !== at + 2) return null
  const code = decodeURIComponent(segments[at + 1]!).toUpperCase()
  return parseTicketCode(code) ? code : null
}

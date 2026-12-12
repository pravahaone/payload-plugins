import type { ReactElement } from 'react'
import { render, toPlainText } from 'react-email'

/** A rendered message: both parts of a `multipart/alternative`. */
type RenderedEmail = {
  html: string
  /** The plain-text alternative, with every link's URL written out. */
  text: string
}

/**
 * The attribute that marks an image whose alt text the text part keeps: a
 * link's only content (`Badges`), so that the link keeps its words.
 * react-email leaves every other image out of the text part.
 */
export const ALT_IN_TEXT = 'data-alt-in-text'

type TextOptions = NonNullable<Parameters<typeof toPlainText>[1]>

/** How the text part is made from the HTML. */
export const TEXT_OPTIONS: TextOptions = {
  formatters: {
    altText: (
      element: { attribs?: Record<string, string> },
      _walk: unknown,
      builder: { addInline: (text: string) => void },
    ) => {
      builder.addInline(element.attribs?.alt ?? '')
    },
  },
  selectors: [{ format: 'altText', selector: `img[${ALT_IN_TEXT}]` }],
}

/**
 * Renders a message to both parts, the text part made from the HTML; it is
 * not optional, as clients, filters and screen readers use it.
 */
export const renderEmail = async (
  element: ReactElement,
): Promise<RenderedEmail> => {
  const html = await render(element)
  return { html, text: toPlainText(html, TEXT_OPTIONS) }
}

// What React escapes in text and attribute values, and how.
const ESCAPES: Record<string, string> = {
  '"': '&quot;',
  '&': '&amp;',
  "'": '&#x27;',
  '<': '&lt;',
  '>': '&gt;',
}

const escapeHtml = (value: string): string =>
  value.replace(/["&'<>]/g, (character) => ESCAPES[character]!)

/**
 * Renders a message once for many recipients, and returns what fills each
 * one's values into both parts. A slot must be put in as given, not in a
 * heading (the text part capitalizes it, which throws); use slots for
 * addresses and links.
 *
 * @example
 * const fill = await renderEmailTemplate(
 *   ['email', 'unsubscribeUrl'],
 *   (slot) => <Issue {...slot} />,
 * )
 * const { html, text } = fill({ email, unsubscribeUrl })
 */
export const renderEmailTemplate = async <Slot extends string>(
  slots: readonly Slot[],
  build: (
    placeholders: Record<Slot, string>,
  ) => Promise<ReactElement> | ReactElement,
): Promise<(values: Record<Slot, string>) => RenderedEmail> => {
  // Letters, digits and underscores only, which neither part rewrites.
  const nonce = crypto.randomUUID().replaceAll('-', '')
  const placeholders = Object.fromEntries(
    slots.map((slot, index) => [slot, `__${nonce}_${index}__`]),
  ) as Record<Slot, string>
  const { html, text } = await renderEmail(await build(placeholders))

  const rest = Object.values<string>(placeholders).reduce(
    (part, placeholder) => part.split(placeholder).join(''),
    html + text,
  )
  if (new RegExp(nonce, 'i').test(rest)) {
    throw new Error(
      `The template changed one of the slots ${slots.join(', ')}.`,
    )
  }

  const fill = (part: string, values: Record<Slot, string>, isHtml: boolean) =>
    slots.reduce((filled, slot) => {
      const value = isHtml ? escapeHtml(values[slot]) : values[slot]
      return filled.split(placeholders[slot]).join(value)
    }, part)

  return (values) => ({
    html: fill(html, values, true),
    text: fill(text, values, false),
  })
}

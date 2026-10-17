import type { ReactElement } from 'react'
import { render, type toPlainText } from 'react-email'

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

const TEXT_OPTIONS: TextOptions = {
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
 * Renders a message to both parts. The text part is not optional: clients
 * and filters that read it exist, the accessibility case for it is real, and
 * the test suite reads links out of it.
 */
export const renderEmail = async (
  element: ReactElement,
): Promise<RenderedEmail> => {
  const [html, text] = await Promise.all([
    render(element),
    render(element, { htmlToTextOptions: TEXT_OPTIONS, plainText: true }),
  ])
  return { html, text }
}

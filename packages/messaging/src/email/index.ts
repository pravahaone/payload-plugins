/**
 * The email components, the layout and its footers, and the renderer. Used
 * on the server, where mail is sent, and free of React context (see
 * {@link EmailContext}).
 * @packageDocumentation
 */
export { emailTheme, type MailTheme } from './theme'
export type { EmailContext } from './context'
export type { AppMessages } from '../options'
export { emailMessages, formatMessage, withAppMessages } from './messages'
export { renderEmail, renderEmailTemplate } from './render'
export { CONTENT_WIDTH, NewsletterFooter } from './components/layout'
export { Heading, Link, Paragraph } from './components/typography'
export { type Fact } from './components/facts'
export { emailKit } from './kit'
export {
  EmailUpload,
  emailImageSource,
  RichText,
  unrenderedBlockTypes,
  type BlockContext,
  type BlockRenderer,
  type RichTextProps,
} from './rich-text/rich-text'
export { isRichTextValue, textOf, type UploadDocument } from './rich-text/nodes'

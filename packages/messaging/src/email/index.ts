/**
 * The email components, the layout and its footers, and the renderer. Used
 * on the server, where mail is sent, and free of React context (see
 * {@link EmailContext}).
 * @packageDocumentation
 */
export { resolveEmailTheme, type MailTheme } from './theme'
export type { EmailContext } from './context'
export type { AppMessages } from '../options'
export { getEmailMessages, formatMessage, mergeAppMessages } from './messages'
export { renderEmail, renderEmailTemplate } from './render-email'
export { CONTENT_WIDTH, NewsletterFooter } from './components/email-layout'
export { Heading, Link, Paragraph } from './components/typography'
export { type Fact } from './components/facts'
export { createEmailKit } from './create-email-kit'
export {
  EmailUpload,
  getEmailImageSource,
  RichText,
  getUnrenderedBlockTypes,
  type BlockContext,
  type BlockRenderer,
  type RichTextProps,
} from './rich-text/rich-text'
export {
  isRichTextValue,
  getNodeText,
  type UploadDocument,
} from './rich-text/nodes'

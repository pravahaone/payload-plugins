'use client'

import { useState, type CSSProperties } from 'react'

import {
  $isInlineBlockNode,
  useInlineBlockComponentContext,
} from '@payloadcms/richtext-lexical/client'
import { $getNodeByKey } from '@payloadcms/richtext-lexical/lexical'
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext'
import { useTranslation } from '@payloadcms/ui'

import { extractPlainText } from '../search/extract-plain-text'
import type {
  ContentTranslationKeys,
  ContentTranslations,
} from '../translations'

/** The most of a note shown on hover. */
const LENGTH = 200

/** Payload's box for an inline block, without its frame and most spacing. */
const UNFRAMED = {
  '--color-bg': 'transparent',
  '--elevation-100-canvas': 'none',
  '--spacer-1': '0.125rem',
  '--spacer-2': '0.125rem',
  '--stroke-width-small': '0',
  color: 'var(--color-text-brand)',
  display: 'inline-block',
  fontSize: '1.1em',
  fontWeight: 700,
  // A raised mark has no height of its own, and could not be pressed.
  lineHeight: 1,
  position: 'relative',
} as CSSProperties

/**
 * The room a finger needs to open the note, over the text and outside its
 * flow, so that no line moves. It is lower than the raised mark, so that the
 * editor's toolbar covers none of it on the first line, and above the next
 * paragraph. The marks lie above it: of two that stand close together, each
 * still opens its own note. The editor keeps this order to itself, below its
 * toolbar.
 */
const TOUCH_AREA = `
@media (pointer: coarse) {
  [data-lexical-editor]:has([data-footnote-area]) { isolation: isolate; }
  [data-footnote-sign] { position: relative; z-index: 2; }
  [data-footnote-area] {
    height: 44px;
    left: 50%;
    position: absolute;
    top: calc(50% + 12px);
    transform: translate(-50%, -50%);
    width: 44px;
    z-index: 1;
  }
}`

/**
 * A footnote in the editor: a raised asterisk in the color of a link, which
 * opens the note, with the start of the note on hover. An empty one has dots
 * after it. It has no number, which is counted over a whole page when that is shown.
 */
export function FootnoteMark() {
  const { InlineBlockContainer, nodeKey = '' } =
    useInlineBlockComponentContext()
  const [editor] = useLexicalComposerContext()
  const { t } = useTranslation<ContentTranslations, ContentTranslationKeys>()
  const [focused, setFocused] = useState(false)
  if (!InlineBlockContainer) return null
  // From the text, not the form, which may hold words that were not saved.
  const note = editor.getEditorState().read(() => {
    const node = $getNodeByKey(nodeKey)
    return $isInlineBlockNode(node)
      ? extractPlainText(node.getFields().note)
      : ''
  })
  const name = t('content:footnote.singular')
  const words =
    note.length > LENGTH ? `${note.slice(0, LENGTH).trimEnd()}…` : note
  const label = words ? `${name}: ${words}` : name
  return (
    <sup
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      style={{
        ...UNFRAMED,
        outline: focused ? '2px solid var(--color-border-selected)' : undefined,
      }}
    >
      <InlineBlockContainer>
        <style href="footnote-mark" precedence="default">
          {TOUCH_AREA}
        </style>
        <span data-footnote-area="" />
        <span aria-label={label} data-footnote-sign="" role="img" title={label}>
          {words ? '*' : '*…'}
        </span>
      </InlineBlockContainer>
    </sup>
  )
}

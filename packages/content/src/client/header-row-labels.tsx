'use client'

import { useRowLabel, useTranslation } from '@payloadcms/ui'

import type {
  ContentTranslationKeys,
  ContentTranslations,
} from '../translations'

// One component per level: `useRowLabel` is typed to its row and the text's
// field differs by level (`label`, `link.label`), so a mismatch fails to
// type-check.

const numbered = (fallback: string, rowNumber?: number): string =>
  rowNumber === undefined
    ? fallback
    : `${fallback} ${String(rowNumber + 1).padStart(2, '0')}`

const RowLabelText = ({
  fallback,
  rowNumber,
  text,
}: {
  fallback: string
  rowNumber?: number
  text?: null | string
}) => {
  const prefix = numbered(fallback, rowNumber)

  return <div>{text ? `${prefix}: ${text}` : prefix}</div>
}

/** Top level: the items on the navigation bar. */
export function NavItemRowLabel() {
  const { t } = useTranslation<ContentTranslations, ContentTranslationKeys>()
  const { data, rowNumber } = useRowLabel<{
    label?: null | string
    panel?: { groups?: unknown[] | null } | null
  }>()

  const groupCount = data?.panel?.groups?.length ?? 0

  // The group count tells a plain link from a section with a panel, which a
  // collapsed row would not otherwise show.
  const suffix =
    groupCount > 0
      ? t('content:panel.rows.columns', { count: groupCount })
      : t('content:panel.rows.plainLink')

  return (
    <RowLabelText
      fallback={t('content:panel.rows.navItem')}
      rowNumber={rowNumber}
      text={data?.label ? `${data.label}${suffix}` : null}
    />
  )
}

/** Second level: a column inside a panel. */
export function GroupRowLabel() {
  const { data, rowNumber } = useRowLabel<{
    items?: unknown[] | null
    label?: null | string
  }>()

  const count = data?.items?.length ?? 0

  return (
    <RowLabelText
      fallback="Column"
      rowNumber={rowNumber}
      text={
        data?.label
          ? `${data.label} (${count} links)`
          : count > 0
            ? `${count} links`
            : null
      }
    />
  )
}

/** Third level: a single link row, with its icon and description. */
export function ItemRowLabel() {
  const { data, rowNumber } = useRowLabel<{
    link?: { label?: null | string } | null
  }>()

  return (
    <RowLabelText
      fallback="Link"
      rowNumber={rowNumber}
      text={data?.link?.label ?? null}
    />
  )
}

/** A header CTA button. */
export function CtaRowLabel() {
  const { t } = useTranslation<ContentTranslations, ContentTranslationKeys>()
  const { data, rowNumber } = useRowLabel<{
    appearance?: null | string
    link?: { label?: null | string } | null
  }>()

  const label = data?.link?.label

  return (
    <RowLabelText
      fallback={t('content:panel.rows.callToAction')}
      rowNumber={rowNumber}
      // The appearance is worth showing collapsed: the rule that matters is
      // "only one filled", and that is checkable at a glance from the list.
      text={
        label
          ? `${label} (${data?.appearance === 'outline' ? t('content:panel.rows.outline') : t('content:panel.rows.filled')})`
          : null
      }
    />
  )
}

/**
 * The row label of a notice: the text of its rich-text message
 * (`data.message`, a Lexical document), so notices can be told apart.
 */
export function NoticeRowLabel() {
  const { t } = useTranslation<ContentTranslations, ContentTranslationKeys>()
  const { data, rowNumber } = useRowLabel<{
    dismissible?: boolean | null
    message?: unknown
    tone?: null | string
  }>()

  const text = lexicalPlainText(data?.message).slice(0, 60)
  const urgent = data?.tone === 'urgent'

  return (
    <RowLabelText
      fallback={
        urgent
          ? t('content:panel.rows.urgentNotice')
          : t('content:panel.rows.notice')
      }
      rowNumber={rowNumber}
      text={text || null}
    />
  )
}

/**
 * Returns a Lexical document's text. It runs on whatever the editor holds
 * mid-edit, such as a half-built node from a paste, and a row label that
 * throws breaks the whole array field, so every branch returns a string.
 */
const lexicalPlainText = (value: unknown): string => {
  const node = value as
    | { children?: unknown[]; root?: { children?: unknown[] }; text?: string }
    | null
    | undefined

  if (!node || typeof node !== 'object') return ''
  if (typeof node.text === 'string') return node.text

  const children = node.root?.children ?? node.children

  if (!Array.isArray(children)) return ''

  return children.map(lexicalPlainText).join(' ').replace(/\s+/g, ' ').trim()
}

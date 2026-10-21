'use client'

import { useRowLabel, useTranslation, type RowLabelProps } from '@payloadcms/ui'

import { socialTypeLabels } from '../lib/social'
import type {
  ContentTranslationKeys,
  ContentTranslations,
} from '../translations'
import type { Footer } from '../types'

// `use`-prefixed because it calls `useRowLabel()` and so is a hook by React's
// rules, one that returns an element rather than a plain value. The
// react-hooks rules-of-hooks check is name-based, and every label component
// below calls this unconditionally from the top of its own render.
function useRowLabelElement<RowDataType>(
  props: RowLabelProps & {
    field?: { labels?: { singular?: string; plural?: string } }
  },
  getLabel: (data: RowDataType) => string | undefined,
) {
  const { t } = useTranslation<ContentTranslations, ContentTranslationKeys>()
  const labelDefault =
    props.field?.labels?.singular || t('content:panel.rows.rowItem')
  const { rowNumber, data } = useRowLabel<RowDataType>()

  const prefix =
    rowNumber !== undefined
      ? `${labelDefault} ${String(rowNumber + 1).padStart(2, '0')}`
      : labelDefault

  const label = getLabel(data)
  return <div>{label ? `${prefix}: ${label}` : prefix}</div>
}

function NavigationGroupsLabel(
  props: RowLabelProps & {
    field?: { labels?: { singular?: string; plural?: string } }
  },
) {
  return useRowLabelElement<NonNullable<Footer['navigationGroups']>[number]>(
    props,
    (data) => data.label,
  )
}

function NavigationLinksLabel(
  props: RowLabelProps & {
    field?: { labels?: { singular?: string; plural?: string } }
  },
) {
  return useRowLabelElement<
    NonNullable<
      NonNullable<Footer['navigationGroups']>[number]['navigationLinks']
    >[number]
  >(props, (data) => data.link.label)
}

function UtilityLinksLabel(
  props: RowLabelProps & {
    field?: { labels?: { singular?: string; plural?: string } }
  },
) {
  return useRowLabelElement<NonNullable<Footer['utilityLinks']>[number]>(
    props,
    (data) => data.link.label,
  )
}

function SocialLinksLabel(
  props: RowLabelProps & {
    field?: { labels?: { singular?: string; plural?: string } }
  },
) {
  return useRowLabelElement<NonNullable<Footer['socialLinks']>[number]>(
    props,
    (data) =>
      data.link.network ? socialTypeLabels[data.link.network] : undefined,
  )
}

export {
  NavigationGroupsLabel,
  NavigationLinksLabel,
  UtilityLinksLabel,
  SocialLinksLabel,
}

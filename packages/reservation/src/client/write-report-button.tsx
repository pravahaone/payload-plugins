'use client'

import { useMemo } from 'react'

import {
  useDocumentDrawer,
  useDocumentInfo,
  useFormFields,
  useTranslation,
} from '@payloadcms/ui'

import type {
  ReservationTranslationKeys,
  ReservationTranslations,
} from '../translations'

/**
 * The "Write the report" button on an event, which opens a new post in a drawer
 * with its kind, event, location and title filled in. Shown once the event is
 * saved (a drawer cannot name an event with no id) and its first session has
 * started. `posts` is the app's posts slug; `location` is whether posts have a
 * `location` field.
 */
export function WriteReportButton({
  location: withLocation,
  posts,
}: {
  location: boolean
  posts: string
}) {
  const { t } = useTranslation<
    ReservationTranslations,
    ReservationTranslationKeys
  >()
  const { id } = useDocumentInfo()
  const [DocumentDrawer, DocumentDrawerToggler] = useDocumentDrawer({
    collectionSlug: posts,
  })
  const { location, started, title } = useFormFields(([fields]) => {
    const value = (path: string) => fields[path]?.value
    const start = value('sessions.0.startTime')
    const rawLocation = value('location')
    const rawTitle = value('title')
    return {
      location:
        typeof rawLocation === 'string' || typeof rawLocation === 'number'
          ? rawLocation
          : (rawLocation as { id?: string } | undefined)?.id,
      started:
        typeof start === 'string' && new Date(start).getTime() <= Date.now(),
      title: typeof rawTitle === 'string' ? rawTitle : '',
    }
  })
  const initialData = useMemo(
    () => ({
      event: id,
      kind: 'report',
      ...(withLocation && location ? { location } : {}),
      title: title ? t('reservation:panel.reportTitle', { title }) : '',
    }),
    [id, location, t, title, withLocation],
  )

  if (!id || !started) return null

  return (
    <div className="field-type">
      <DocumentDrawerToggler buttonStyle="secondary">
        {t('reservation:panel.writeReport')}
      </DocumentDrawerToggler>
      <DocumentDrawer initialData={initialData} />
    </div>
  )
}

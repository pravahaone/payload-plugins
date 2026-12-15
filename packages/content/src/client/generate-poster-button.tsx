'use client'

import { useState, useTransition } from 'react'

import {
  Button,
  useConfig,
  useField,
  useFormFields,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL } from 'payload/shared'

import { getId } from '@pravahaone/shared'

import { CONTENT_SLUGS } from '../slugs'
import type {
  ContentTranslationKeys,
  ContentTranslations,
} from '../translations'

const SEEK_SECONDS = 1

// A poster never outweighs, on a phone, the video it stands in for.
const MAX_WIDTH = 1600

/**
 * The "Generate from video" button: draws a frame a little way into the
 * hero's video in the browser, uploads it as a media document, and sets
 * `hero.posterImage` to it. It refuses when a poster is already set.
 */
export function GeneratePosterButton({
  field,
}: {
  /** The poster field, as Payload passes it: its upload collection. */
  field?: { relationTo?: string | string[] }
}) {
  const { i18n, t } = useTranslation<
    ContentTranslations,
    ContentTranslationKeys
  >()
  const { config } = useConfig()
  const uploads =
    typeof field?.relationTo === 'string'
      ? field.relationTo
      : CONTENT_SLUGS.media
  const api = (path: string) =>
    formatAdminURL({ apiRoute: config.routes.api, path: `/${uploads}${path}` })
  const headers = { 'Accept-Language': i18n.language }
  const { setValue, value } = useField<number | string>({
    path: 'hero.posterImage',
  })

  // The form's value, not the saved document's: the video may be unsaved.
  const media = useFormFields(([fields]) => fields?.['hero.media']?.value)

  // Where the work has got to, or why it stopped.
  const [status, setStatus] = useState<null | string>(null)

  // The pending state is React's transition, as in Payload's own plugins:
  // the panel asks the app for no query client.
  const [generating, startGenerating] = useTransition()
  const makePoster = async (video: unknown): Promise<number | string> => {
    setStatus(t('content:panel.poster.loading'))

    // The form holds an id or a document; `<video>` needs the file's URL.
    const lookup = await requests.get(api(`/${String(getId(video))}?depth=0`), {
      headers,
    })

    if (!lookup.ok) {
      throw new Error(t('content:panel.poster.couldNotLoad'))
    }

    const doc = (await lookup.json()) as {
      mimeType?: string
      url?: string
    }

    if (!doc.url) {
      throw new Error(t('content:panel.poster.noFile'))
    }

    if (!doc.mimeType?.startsWith('video/')) {
      throw new Error(t('content:panel.poster.notVideo'))
    }

    const frame = await captureFrame(doc.url, t)

    setStatus(t('content:panel.poster.uploading'))

    // Media requires `alt`; a poster's says plainly what it is.
    const body = new FormData()
    body.append('file', frame, 'poster.jpg')
    body.append(
      '_payload',
      JSON.stringify({ alt: t('content:panel.poster.alt') }),
    )

    const upload = await requests.post(api(''), { body, headers })

    if (!upload.ok) {
      throw new Error(t('content:panel.poster.couldNotSave'))
    }

    const created = (await upload.json()) as { doc?: { id: number | string } }

    if (!created.doc?.id) {
      throw new Error(t('content:panel.poster.noId'))
    }

    return created.doc.id
  }
  const generate = (video: unknown) =>
    startGenerating(async () => {
      try {
        setValue(await makePoster(video))
        setStatus(t('content:panel.poster.generated'))
      } catch (error) {
        setStatus(
          error instanceof Error
            ? error.message
            : t('content:panel.poster.wentWrong'),
        )
      }
    })

  const start = () => {
    if (value) {
      setStatus(t('content:panel.poster.alreadySet'))
    } else if (!media) {
      setStatus(t('content:panel.poster.pickVideo'))
    } else {
      generate(media)
    }
  }

  return (
    <div style={{ marginBottom: '1rem' }}>
      <Button
        buttonStyle="secondary"
        disabled={generating}
        margin={false}
        onClick={start}
        size="medium"
      >
        {generating
          ? t('content:panel.poster.generating')
          : t('content:panel.poster.generate')}
      </Button>

      <div aria-live="polite" role="status">
        {status ? (
          <div
            style={{
              color: 'var(--color-text-secondary)',
              marginTop: '0.5rem',
            }}
          >
            {status}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Decodes one frame of a video into a JPEG blob. Remote storage needs a CORS
 * rule on its bucket, or the tainted canvas makes `toBlob` throw a
 * `SecurityError`.
 */
async function captureFrame(
  url: string,
  t: (key: ContentTranslationKeys) => string,
): Promise<Blob> {
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.muted = true
  video.preload = 'auto'
  video.src = url

  await new Promise<void>((resolve, reject) => {
    const fail = () =>
      reject(new Error(t('content:panel.poster.frameNotDecoded')))

    video.onerror = fail
    video.onloadedmetadata = () => {
      // Frame zero is often black, so the draw waits for `seeked`; a seek
      // past the end never fires it.
      video.currentTime = Math.min(SEEK_SECONDS, (video.duration || 0) / 2)
    }
    video.onseeked = () => resolve()
  })

  const scale = Math.min(1, MAX_WIDTH / (video.videoWidth || MAX_WIDTH))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)

  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error(t('content:panel.poster.noCanvas'))
  }

  context.drawImage(video, 0, 0, canvas.width, canvas.height)

  return new Promise<Blob>((resolve, reject) => {
    // JPEG, since a photographic frame as PNG runs to megabytes.
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error(t('content:panel.poster.frameNotEncoded'))),
      'image/jpeg',
      0.82,
    )
  })
}

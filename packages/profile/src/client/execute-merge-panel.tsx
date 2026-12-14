'use client'

import { useState } from 'react'

import {
  Banner,
  Button,
  TextInput,
  useConfig,
  useDocumentInfo,
  useFormFields,
  toast,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL, parseErrorResponse } from 'payload/shared'

import type {
  ProfileTranslationKeys,
  ProfileTranslations,
} from '../translations'

type ExecuteState = 'idle' | 'running' | 'succeeded'
type CancelState = 'cancelled' | 'cancelling' | 'idle'

/**
 * The admin panel's controls on a merge request that carry it out or cancel
 * it: the second step after `StartMergeButton` on the user's document.
 * Carrying out is offered only at `status === 'confirmed'`, as the endpoint
 * requires, once both sides have confirmed by email.
 *
 * The two email inputs start blank, not filled from `survivorEmailSnapshot`
 * and `loserEmailSnapshot`: the endpoint confirms the accounts' current
 * addresses, and a snapshot would hide an address changed since the request.
 *
 * Cancelling writes `status: 'cancelled'` directly, which the field allows
 * `profile.mergeUsers` before the merge completes. Neither action reloads
 * the form; what a merge moved stays on screen, and any other result is a
 * toast, as Payload's plugins report an outcome.
 */
export function ExecuteMergePanel() {
  const { i18n, t } = useTranslation<
    ProfileTranslations,
    ProfileTranslationKeys
  >()
  const { config } = useConfig()
  const { collectionSlug, id } = useDocumentInfo()
  const url = (path: string) =>
    formatAdminURL({
      apiRoute: config.routes.api,
      path: `/${collectionSlug}/${String(id)}${path}`,
    })
  const headers = {
    'Accept-Language': i18n.language,
    'Content-Type': 'application/json',
  }
  const status = useFormFields(
    ([fields]) => fields?.status?.value as string | undefined,
  )

  const [confirmSurvivorEmail, setConfirmSurvivorEmail] = useState('')
  const [confirmLoserEmail, setConfirmLoserEmail] = useState('')
  const [executeState, setExecuteState] = useState<ExecuteState>('idle')
  const [executeMessage, setExecuteMessage] = useState<null | string>(null)

  const [cancelState, setCancelState] = useState<CancelState>('idle')

  if (status !== 'pending' && status !== 'confirmed') return null

  const executeDisabled =
    executeState === 'running' || executeState === 'succeeded'

  const execute = async () => {
    if (!id || executeDisabled) return
    if (!confirmSurvivorEmail.trim() || !confirmLoserEmail.trim()) return

    setExecuteState('running')

    try {
      const response = await requests.post(url('/execute'), {
        body: JSON.stringify({
          confirmLoserEmail: confirmLoserEmail.trim(),
          confirmSurvivorEmail: confirmSurvivorEmail.trim(),
        }),
        headers,
      })
      const data = (await response.json().catch(() => ({}))) as {
        discarded?: string[]
        ok?: boolean
        repointed?: string[]
      }

      if (!response.ok || !data.ok) {
        setExecuteState('idle')
        // A refusal is Payload's error body; the server's sentence is staff's.
        toast.error(
          (response.ok
            ? undefined
            : parseErrorResponse({ body: data }).nonFieldErrors[0]?.message) ||
            t('profile:panel.merge.failed'),
        )
        return
      }

      setExecuteState('succeeded')
      const lines = [
        t('profile:panel.merge.merged'),
        data.repointed && data.repointed.length > 0
          ? t('profile:panel.merge.repointed', {
              items: data.repointed.join('; '),
            })
          : undefined,
        data.discarded && data.discarded.length > 0
          ? t('profile:panel.merge.discarded', {
              items: data.discarded.join('; '),
            })
          : undefined,
        t('profile:panel.merge.reload'),
      ].filter((line): line is string => Boolean(line))
      setExecuteMessage(lines.join(' '))
    } catch {
      setExecuteState('idle')
      toast.error(t('profile:panel.merge.failed'))
    }
  }

  const cancel = async () => {
    if (!id || cancelState === 'cancelling' || cancelState === 'cancelled')
      return

    setCancelState('cancelling')

    try {
      const response = await requests.patch(url(''), {
        body: JSON.stringify({
          cancelledAt: new Date().toISOString(),
          status: 'cancelled',
        }),
        headers,
      })

      if (!response.ok) throw new Error(response.statusText)

      setCancelState('cancelled')
      toast.success(t('profile:panel.merge.cancelled'))
    } catch {
      setCancelState('idle')
      toast.error(t('profile:panel.merge.couldNotCancel'))
    }
  }

  return (
    <div
      style={{ marginBottom: '1rem', marginTop: '0.5rem', maxWidth: '28rem' }}
    >
      {status === 'confirmed' ? (
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
            {t('profile:panel.merge.executeHeading')}
          </div>
          <div
            style={{
              color: 'var(--color-text-secondary)',
              marginBottom: '0.5rem',
            }}
          >
            {t('profile:panel.merge.executeDescription')}
          </div>
          <div
            style={{ display: 'grid', gap: '0.5rem', marginBottom: '0.5rem' }}
          >
            <TextInput
              label={t('profile:panel.merge.survivorEmailPlaceholder')}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setConfirmSurvivorEmail(event.target.value)
              }
              path="mergeSurvivorEmail"
              readOnly={executeDisabled}
              value={confirmSurvivorEmail}
            />
            <TextInput
              label={t('profile:panel.merge.loserEmailPlaceholder')}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setConfirmLoserEmail(event.target.value)
              }
              path="mergeLoserEmail"
              readOnly={executeDisabled}
              value={confirmLoserEmail}
            />
          </div>
          <Button
            disabled={
              executeDisabled ||
              !confirmSurvivorEmail.trim() ||
              !confirmLoserEmail.trim()
            }
            margin={false}
            onClick={() => void execute()}
            size="medium"
          >
            {executeState === 'running'
              ? t('profile:panel.merge.merging')
              : t('profile:panel.merge.execute')}
          </Button>
          <div aria-live="polite" role="status">
            {executeMessage ? (
              <Banner type="success">{executeMessage}</Banner>
            ) : null}
          </div>
        </div>
      ) : null}

      <div>
        <Button
          buttonStyle="secondary"
          disabled={cancelState === 'cancelling' || cancelState === 'cancelled'}
          margin={false}
          onClick={() => void cancel()}
          size="medium"
        >
          {cancelState === 'cancelling'
            ? t('profile:panel.merge.cancelling')
            : t('profile:panel.merge.cancel')}
        </Button>
      </div>
    </div>
  )
}

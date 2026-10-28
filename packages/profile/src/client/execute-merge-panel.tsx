'use client'

import { useState } from 'react'

import {
  Button,
  TextInput,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL } from 'payload/shared'

import type {
  ProfileTranslationKeys,
  ProfileTranslations,
} from '../translations'

type ExecuteState = 'error' | 'idle' | 'running' | 'succeeded'
type CancelState = 'cancelled' | 'cancelling' | 'error' | 'idle'

/**
 * Staff-side second half of the merge flow, rendered on the merge request's
 * own document; `StartMergeButton` (on `Users`) is the first step. Offers
 * "execute" and "cancel" for a pending or confirmed request.
 *
 * Execute is offered only at `status === 'confirmed'`, mirroring the
 * endpoint's own refusal, so the two email inputs do not appear as if there
 * were anything to submit before both sides have confirmed by email.
 *
 * The two email inputs are deliberately blank, not prefilled from
 * `survivorEmailSnapshot`/`loserEmailSnapshot`. The execute endpoint exists
 * to confirm the accounts' current addresses, not the snapshot taken at
 * request time; prefilling from the snapshot would defeat that check in the
 * one case it exists to catch (an address changed since the request was
 * opened).
 *
 * Cancel does not go through an endpoint: `status` allows `profile.mergeUsers`
 * one write by hand, to `cancelled` before the merge completes. Neither action re-fetches or patches the surrounding Payload form
 * state afterward; both report the result and tell staff to reload, the
 * same shape every other admin action button uses.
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
  const [cancelMessage, setCancelMessage] = useState<null | string>(null)

  if (status !== 'pending' && status !== 'confirmed') return null

  const executeDisabled =
    executeState === 'running' || executeState === 'succeeded'

  const execute = async () => {
    if (!id || executeDisabled) return
    if (!confirmSurvivorEmail.trim() || !confirmLoserEmail.trim()) return

    setExecuteState('running')
    setExecuteMessage(null)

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
        message?: string
        ok?: boolean
        repointed?: string[]
      }

      if (!response.ok || !data.ok) {
        setExecuteState('error')
        setExecuteMessage(data.message ?? t('profile:panel.merge.failed'))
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
      setExecuteState('error')
      setExecuteMessage(t('profile:panel.merge.failed'))
    }
  }

  const cancel = async () => {
    if (!id || cancelState === 'cancelling' || cancelState === 'cancelled')
      return

    setCancelState('cancelling')
    setCancelMessage(null)

    try {
      const response = await requests.patch(url(''), {
        body: JSON.stringify({
          cancelledAt: new Date().toISOString(),
          status: 'cancelled',
        }),
        headers,
      })

      if (!response.ok) {
        setCancelState('error')
        setCancelMessage(t('profile:panel.merge.couldNotCancel'))
        return
      }

      setCancelState('cancelled')
      setCancelMessage(t('profile:panel.merge.cancelled'))
    } catch {
      setCancelState('error')
      setCancelMessage(t('profile:panel.merge.couldNotCancel'))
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
              <div
                style={{
                  color:
                    executeState === 'error'
                      ? 'var(--color-text-danger)'
                      : 'var(--color-text-secondary)',
                  marginTop: '0.5rem',
                }}
              >
                {executeMessage}
              </div>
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
        <div aria-live="polite" role="status">
          {cancelMessage ? (
            <div
              style={{
                color:
                  cancelState === 'error'
                    ? 'var(--color-text-danger)'
                    : 'var(--color-text-secondary)',
                marginTop: '0.5rem',
              }}
            >
              {cancelMessage}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

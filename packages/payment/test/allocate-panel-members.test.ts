import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { AllocatePanel } from '../src/client/allocate-panel'
import { createIncomingPaymentsCollection } from '../src/inbox/create-incoming-payments-collection'
import { resolvePaymentOptions } from '../src/options'

/**
 * On a site that keeps its admins (`admin.user: 'admins'`) apart from the
 * members who pay (`slugMap.users: 'members'`), the Allocate panel lists and
 * reads members from `members`, where the server looks the chosen id up.
 */

/** What the panel asked Payload's list drawer and its reads for. */
const drawers: { collectionSlugs: string[] }[] = []

vi.mock('@payloadcms/ui', () => ({
  Button: () => null,
  CheckboxInput: () => null,
  TextareaInput: () => null,
  TextInput: () => null,
  toast: { error: () => undefined, success: () => undefined },
  useConfig: () => ({
    config: {
      admin: { custom: { country: 'US' }, user: 'admins' },
      routes: { api: '/api' },
      serverURL: '',
    },
    getEntityConfig: () => ({ admin: { useAsTitle: 'email' } }),
  }),
  useDocumentInfo: () => ({ id: 'payment-1' }),
  useFormFields: (select: (fields: unknown[]) => unknown) =>
    select([{ amount: { value: 5000 }, currency: { value: 'usd' } }]),
  useListDrawer: (args: { collectionSlugs: string[] }) => {
    drawers.push(args)
    return [
      () => null,
      () => null,
      { closeDrawer: () => {}, openDrawer: () => {} },
    ]
  },
  usePayloadAPI: () => [
    { data: {}, isError: false, isLoading: true },
    { setParams: () => undefined },
  ],
  useRouter: () => ({ refresh: () => undefined }),
  useTranslation: () => ({ i18n: { language: 'en' }, t: (key: string) => key }),
}))
vi.mock('@payloadcms/ui/shared', () => ({ requests: {} }))

describe('the Allocate panel on a site whose members are not its admins', () => {
  it('lets staff choose from the collection the server looks members up in', () => {
    const options = resolvePaymentOptions({
      access: { reconcilePayments: () => true },
      slugMap: { users: 'members' },
    } as never)
    expect(options.slugMap.users).toBe('members')
    // The panel as the server registers it, with whatever props it gives.
    const collection = createIncomingPaymentsCollection(options)
    const field = (
      collection.fields as { admin?: { components?: { Field?: unknown } } }[]
    ).find((candidate) =>
      JSON.stringify(candidate.admin?.components?.Field ?? '').includes(
        'AllocatePanel',
      ),
    )!
    const registered = field.admin!.components!.Field as
      | string
      | { clientProps?: Record<string, unknown> }
    const props =
      typeof registered === 'object' ? (registered.clientProps ?? {}) : {}

    drawers.length = 0
    renderToString(createElement(AllocatePanel as never, props))
    expect(drawers.at(-1)?.collectionSlugs).toEqual(['members'])
  })
})

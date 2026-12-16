import { describe, expect, it, vi } from 'vitest'

import type { CollectionConfig, Config, Payload } from 'payload'

import { subscriptionPlugin, type SubscriptionAccess } from '../src'
import type { SubscriptionOptions } from '../src/options'

vi.setConfig({ testTimeout: 60_000 })

const allowed = () => true

const ACCESS: SubscriptionAccess = {
  manageIssueRecords: allowed,
  manageSubscribers: allowed,
  removeSuppressions: allowed,
  readIssues: allowed,
  resendIssues: allowed,
}

const getCollections = (): CollectionConfig[] => [
  { slug: 'users', auth: true, fields: [{ name: 'name', type: 'text' }] },
  { slug: 'tags', fields: [{ name: 'slug', type: 'text' }] },
  {
    slug: 'posts',
    fields: [{ name: 'title', type: 'text' }],
    versions: { drafts: true },
  },
]

/** What the plugin logs at start-up, given its `postalAddress` option. */
const warningsAtStart = async (
  postalAddress?: SubscriptionOptions['postalAddress'],
): Promise<string[]> => {
  const config = await subscriptionPlugin({
    access: ACCESS,
    collections: ['posts'],
    ...(postalAddress ? { postalAddress } : {}),
  })({ collections: getCollections() } as Config)
  const warn = vi.fn()
  const payload = {
    config,
    db: {
      beginTransaction: async () => 'tx',
      rollbackTransaction: async () => undefined,
    },
    logger: { warn },
  } as unknown as Payload
  await config.onInit?.(payload)
  return warn.mock.calls.map((call) => String(call.at(-1)))
}

describe('the start-up warning on the postal address', () => {
  it('names the option when it is not set', async () => {
    expect(await warningsAtStart()).toEqual([
      'subscription: no postal address is set, so newsletter issues carry none; anti-spam laws ask for one (the `postalAddress` option)',
    ])
  })

  it('says the option returned no address when it is set and finds none', async () => {
    expect(
      await warningsAtStart(async () => ({ name: 'Example Organization' })),
    ).toEqual([
      'subscription: the `postalAddress` option returned no address, so newsletter issues carry none; anti-spam laws ask for one',
    ])
  })

  it('leaves a read that fails to its own warning', async () => {
    expect(
      await warningsAtStart(async () => {
        throw new Error('unreachable')
      }),
    ).toEqual(['could not read the postal address for mail'])
  })

  it('says nothing when the option finds an address', async () => {
    expect(
      await warningsAtStart(async () => ({
        addressLines: ['1 Example Street', 'Example Town'],
        name: 'Example Organization',
      })),
    ).toEqual([])
  })
})

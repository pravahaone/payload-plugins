import { expect, it } from 'vitest'

import { buildConfig, type Field } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { appConfig, appPlugins } from '../dev/app'

const named = (fields: Field[], name: string) =>
  fields.find((field) => fieldAffectsData(field) && field.name === name) as
    | Extract<Field, { type: 'group' }>
    | undefined

it('describes the guest’s email of a stay and of a registration alike', async () => {
  const config = await buildConfig(
    appConfig(appPlugins({ stays: true }).flat()),
  )
  for (const slug of ['reservations', 'registrations']) {
    const { flattenedFields } = config.collections.find(
      (collection) => collection.slug === slug,
    )!
    const email = named(
      named(flattenedFields as Field[], 'guest')?.fields ?? [],
      'email',
    )
    const description = email?.admin?.description as (args: {
      t: (key: string) => string
    }) => string
    expect([slug, description({ t: (key) => key })]).toEqual([
      slug,
      'reservation:hostedGuest.emailDescription',
    ])
  }
}, 60_000)

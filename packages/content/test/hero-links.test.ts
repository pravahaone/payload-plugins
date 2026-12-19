import { describe, expect, it } from 'vitest'

import type { ArrayField, GroupField } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { hero } from '../src/heros/config'
import { CONTENT_SLUGS } from '../src/slugs'

describe('a hero’s links in the panel', () => {
  const links = (hero(CONTENT_SLUGS) as GroupField).fields.find(
    (field) => fieldAffectsData(field) && field.name === 'links',
  ) as ArrayField
  const offered = (type: string) =>
    links.admin?.condition?.({}, { type }, {} as never) ?? true

  it('are offered for the heroes that draw them', () => {
    expect(offered('highImpact')).toBe(true)
    expect(offered('mediumImpact')).toBe(true)
  })

  it('are not offered for the low impact hero, which draws none', () => {
    expect(offered('lowImpact')).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'

import type { Field, GroupField, RowField } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { link } from '../src/fields/link'

/**
 * With a label, the link field's reference or URL takes half the row beside
 * the label (`width: '50%'`).
 */
describe('the link field with a label', () => {
  it('sets the reference and the URL to half the row, beside the label', () => {
    const group = link({ enableLabel: true }) as GroupField
    const row = group.fields.find(
      (field): field is RowField =>
        field.type === 'row' &&
        field.fields.some((f) => fieldAffectsData(f) && f.name === 'label'),
    )!
    const width = (name: string) =>
      (
        row.fields.find(
          (f) => fieldAffectsData(f) && f.name === name,
        ) as Field & {
          admin?: { width?: string }
        }
      ).admin?.width
    expect(width('label'), 'control: the label').toBe('50%')
    expect.soft(width('reference'), 'width of reference').toBe('50%')
    expect.soft(width('url'), 'width of url').toBe('50%')
  })
})

import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PANEL_PRESET,
  PANEL_PRESETS,
  panelPresetOf,
  within,
} from '../src/globals/header/presets'

describe('the panel presets', () => {
  it('ship four, with the described one as the default look', () => {
    expect(PANEL_PRESETS.map(({ name }) => name)).toEqual([
      'links',
      'described',
      'tiles',
      'feature',
    ])
    expect(panelPresetOf(PANEL_PRESETS, DEFAULT_PANEL_PRESET)?.rows).toBe(
      'described',
    )
    expect(panelPresetOf(PANEL_PRESETS, 'feature')?.widget).toBe('required')
    expect(panelPresetOf(PANEL_PRESETS, 'tiles')?.items).toEqual([2, 4])
  })

  it('answer whether a count lies within bounds', () => {
    expect(within(2, [1, 3])).toBe(true)
    expect(within(4, [1, 3])).toBe(false)
    expect(within(0, [1, 3])).toBe(false)
  })
})

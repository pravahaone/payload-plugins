import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PANEL_PRESET,
  PANEL_PRESETS,
  findPanelPreset,
  isWithinBounds,
} from '../src/globals/header/presets'

describe('the panel presets', () => {
  it('ship four, with the described one as the default look', () => {
    expect(PANEL_PRESETS.map(({ name }) => name)).toEqual([
      'links',
      'described',
      'tiles',
      'feature',
    ])
    expect(findPanelPreset(PANEL_PRESETS, DEFAULT_PANEL_PRESET)?.rows).toBe(
      'described',
    )
    expect(findPanelPreset(PANEL_PRESETS, 'feature')?.widget).toBe('required')
    expect(findPanelPreset(PANEL_PRESETS, 'tiles')?.items).toEqual([2, 4])
  })

  it('answer whether a count lies within bounds', () => {
    expect(isWithinBounds(2, [1, 3])).toBe(true)
    expect(isWithinBounds(4, [1, 3])).toBe(false)
    expect(isWithinBounds(0, [1, 3])).toBe(false)
  })
})

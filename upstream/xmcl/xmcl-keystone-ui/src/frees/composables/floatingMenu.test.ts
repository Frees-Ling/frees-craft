import { describe, expect, it } from 'vitest'
import { floatingMenuPosition } from './floatingMenu'
describe('instance menu viewport placement', () => {
  it('opens above a card trigger when the lower edge cannot fit all actions', () => {
    const p = floatingMenuPosition({ right: 500, top: 540, bottom: 572 }, { width: 220, height: 300 }, { width: 960, height: 640 })
    expect(p.top).toBe(234)
    expect(p.top + 300).toBeLessThan(640)
  })
  it('keeps the entire menu within narrow windows and caps oversized lists for scrolling', () => {
    const p = floatingMenuPosition({ right: 790, top: 200, bottom: 232 }, { width: 220, height: 900 }, { width: 800, height: 400 })
    expect(p.left).toBeGreaterThanOrEqual(8)
    expect(p.left + 220).toBeLessThanOrEqual(792)
    expect(p.top).toBe(8)
    expect(p.maxHeight).toBe(384)
  })
  it('uses the trigger right edge when there is room below', () => {
    expect(floatingMenuPosition({ right: 450, top: 100, bottom: 132 }, { width: 220, height: 280 }, { width: 1200, height: 720 })).toMatchObject({ left: 230, top: 138 })
  })
})

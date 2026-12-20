import { describe, expect, it } from 'vitest'
import { updateSailingSpeed } from './sailingSpeed'

describe('Sailing speed presentation', () => {
  it('uses elapsed observation time for acceleration and deceleration', () => {
    const start = updateSailingSpeed(null, 3, 1000)
    const faster = updateSailingSpeed(start, 6, 4000)
    expect(faster!.speed).toBeCloseTo(3 + 3 * (1 - Math.exp(-1)))
    const slower = updateSailingSpeed(faster, 2, 5500)
    expect(slower!.speed).toBeCloseTo(faster!.speed + (2 - faster!.speed) * (1 - Math.exp(-0.5)))
    expect(updateSailingSpeed(slower, 20, 5500)).toEqual(slower)
  })
  it('applies accepted stops immediately and resets after a GPS interruption', () => {
    const moving = updateSailingSpeed(null, 6, 1000)
    expect(updateSailingSpeed(moving, 0, 2000)!.speed).toBe(0)
    expect(updateSailingSpeed(moving, 2, 6000)!.speed).toBe(2)
  })
})

import { describe, expect, it } from 'vitest'
import { nextVmgDisplay } from './vmgDisplay'

describe('display-only VMG retention', () => {
  it('shows no value before valid GPS, holds through rejection, and resumes updates', () => {
    let display = nextVmgDisplay(null, 'race-a/wind-a/session-a', null)
    expect(display.value).toBeNull()
    display = nextVmgDisplay(display, display.context, 4.2)
    expect(display.value).toBe(4.2)
    display = nextVmgDisplay(display, display.context, null)
    expect(display.value).toBe(4.2)
    display = nextVmgDisplay(display, display.context, 3.8)
    expect(display.value).toBe(3.8)
  })

  it.each(['race-b/wind-a/session-a', 'race-a/wind-b/session-a', 'race-a/wind-a/session-b', null])(
    'clears on a changed or invalidated display context: %s', context => {
      const previous = nextVmgDisplay(null, 'race-a/wind-a/session-a', 4.2)
      const reset = nextVmgDisplay(previous, context, null)
      expect(reset.value).toBeNull()
      expect(nextVmgDisplay(reset, previous.context, null).value).toBeNull()
    },
  )

  it('cannot retain a value without compatible context or accept nonfinite input', () => {
    expect(nextVmgDisplay(null, null, 4.2).value).toBeNull()
    expect(nextVmgDisplay(null, 'race', NaN).value).toBeNull()
  })
})

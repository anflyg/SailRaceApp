import { describe, expect, it } from 'vitest'
import { countdownPhrase } from './spokenAccessibility'

describe('spoken countdown boundaries', () => {
  it('announces half-minutes, 20, 15, and every second 10 through 1 once', () => {
    const actual = Array.from({ length: 301 }, (_, seconds) => seconds).filter(seconds => countdownPhrase(seconds, 'sv') !== null)
    expect(actual).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300])
    expect(countdownPhrase(-1, 'sv')).toBeNull()
    expect(countdownPhrase(90, 'sv')).toBe('1 minut 30 sekunder')
    expect(countdownPhrase(30, 'sv')).toBe('30')
  })
})

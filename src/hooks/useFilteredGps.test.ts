import { describe, expect, it } from 'vitest'
import { GpsMotionEstimator } from '../domain/gpsMotion'
import { NO_TACTICAL_HEADING } from '../domain/tacticalHeading'
import type { LiveGpsReading } from '../types'

function fix(seconds: number, north: number, overrides: Partial<LiveGpsReading> = {}): LiveGpsReading {
  return { latitude: north / 111194.9266, longitude: 0, timestamp: seconds * 1000, status: 'watching', error: null,
    speedKnots: 1.5, courseDegrees: 180, courseReliable: true, accuracyMeters: 3,
    speedAccuracyMetersPerSecond: 1.18, courseAccuracyDegrees: 42, ...overrides }
}

describe('timestamped motion estimates', () => {
  it('uses the position vector for meter-per-second and angular uncertainty seen on iPhone', () => {
    const estimator = new GpsMotionEstimator()
    let motion
    for (let second = 0; second <= 18; second += 2) {
      motion = estimator.add(fix(second, second * 1.5 / 1.943844), NO_TACTICAL_HEADING, second * 1000)
    }
    expect(motion?.timestamp).toBe(18000)
    expect(motion?.speedKnots).toBeCloseTo(1.5, 5)
    expect(motion?.courseDegrees).toBe(0)
  })

  it('keeps elapsed-time support at both high and irregular low cadence', () => {
    for (const timestamps of [Array.from({ length: 180 }, (_, i) => i * 0.1), [0, 2, 4.3, 6.4, 8.5, 10.7, 12.6, 14.8, 17.1]]) {
      const estimator = new GpsMotionEstimator()
      let motion
      for (const time of timestamps) motion = estimator.add(fix(time, time * 1.5 / 1.943844), NO_TACTICAL_HEADING, time * 1000)
      expect(motion?.speedKnots).toBeCloseTo(1.5, 5)
      expect(motion?.courseDegrees).toBe(0)
    }
  })

  it('rejects duplicate, delayed and out-of-order input and drops pre-gap evidence', () => {
    const estimator = new GpsMotionEstimator()
    expect(estimator.add(fix(1, 0), NO_TACTICAL_HEADING, 7000)).toBeNull()
    expect(estimator.add(fix(8, 8), NO_TACTICAL_HEADING, 8000)?.sampleCount).toBe(1)
    expect(estimator.add(fix(8, 80), NO_TACTICAL_HEADING, 8000)).toBeNull()
    expect(estimator.add(fix(7, 7), NO_TACTICAL_HEADING, 8000)).toBeNull()
    expect(estimator.add(fix(9, 9), NO_TACTICAL_HEADING, 9000)?.sampleCount).toBe(2)
    expect(estimator.add(fix(16, 16), NO_TACTICAL_HEADING, 16000)).toMatchObject({ sampleCount: 1, courseDegrees: null })
  })

  it('isolates a position spike, withholds frozen motion and never stamps cached COG as current', () => {
    const estimator = new GpsMotionEstimator()
    const add = (second: number, north: number, options?: Partial<LiveGpsReading>) =>
      estimator.add(fix(second, north, options), NO_TACTICAL_HEADING, second * 1000)
    for (let second = 0; second <= 16; second++) add(second, second)
    expect(add(17, 1000)).toMatchObject({ speedKnots: null, courseDegrees: null })
    expect(add(18, 18)).toMatchObject({ courseDegrees: 0 })
    expect(add(19, 18)).toMatchObject({ courseDegrees: null })
    expect(add(21, 18)).toMatchObject({ speedKnots: 0, courseDegrees: null })
    for (let second = 22; second <= 84; second++) {
      expect(add(second, 18, { courseDegrees: null })).toMatchObject({ timestamp: second * 1000, courseDegrees: null })
    }
  })

  it('uses HDG to clear the pre-turn baseline and lets GPS recover with a different COG', () => {
    const estimator = new GpsMotionEstimator()
    for (let second = 0; second <= 16; second++) estimator.add(fix(second, second), { degrees: 100, timestamp: second * 1000 }, second * 1000)
    expect(estimator.add(fix(17, 17), { degrees: 185, timestamp: 17000 }, 17000)?.courseDegrees).toBeNull()
    let motion
    for (let second = 18; second <= 35; second++) motion = estimator.add(fix(second, second), { degrees: 185, timestamp: second * 1000 }, second * 1000)
    expect(motion?.courseDegrees).toBe(0)
  })
})

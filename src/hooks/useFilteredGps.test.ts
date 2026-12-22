import { describe, expect, it } from 'vitest'
import { updateSailingSpeed, type SailingSpeedState } from '../features/race/sailingSpeed'
import { GpsMotionEstimator } from '../domain/gpsMotion'
import { NO_TACTICAL_HEADING } from '../domain/tacticalHeading'
import type { LiveGpsReading } from '../types'

function fix(seconds: number, north: number, overrides: Partial<LiveGpsReading> = {}): LiveGpsReading {
  return { latitude: north / 111194.9266, longitude: 0, timestamp: seconds * 1000, status: 'watching', error: null,
    speedKnots: 1.5, courseDegrees: 180, courseReliable: true, accuracyMeters: 3,
    speedAccuracyMetersPerSecond: 1.18, courseAccuracyDegrees: 42, ...overrides }
}

describe('timestamped motion estimates', () => {
  it('keeps native scalar speed through course and position loss, then expires its original evidence', () => {
    const estimator = new GpsMotionEstimator()
    const add = (seconds: number, overrides: Partial<LiveGpsReading> = {}) => estimator.add(
      fix(seconds, 0, { latitude: null, courseDegrees: null, ...overrides }),
      { degrees: seconds * 45, timestamp: seconds * 1000 }, seconds * 1000,
    )
    expect(add(1)?.scalarSpeed).toMatchObject({ speedKnots: 1.5, observedAt: 1000, source: 'native' })
    expect(add(2)?.scalarSpeed).toMatchObject({ speedKnots: 1.5, observedAt: 2000 })
    expect(add(3, { speedKnots: null })?.scalarSpeed?.observedAt).toBe(2000)
    expect(add(7, { speedKnots: null })?.scalarSpeed).toBeNull()
    expect(add(8, { speedKnots: 2 })?.speedKnots).toBe(2)
  })

  it('rejects one isolated scalar spike and immediately accepts a measured stop', () => {
    const estimator = new GpsMotionEstimator()
    const add = (seconds: number, speedKnots: number) => estimator.add(
      fix(seconds, seconds, { speedKnots }), NO_TACTICAL_HEADING, seconds * 1000,
    )
    add(1, 2)
    expect(add(2, 20)?.scalarSpeed).toMatchObject({ speedKnots: 2, observedAt: 1000 })
    expect(add(3, 2)?.scalarSpeed).toMatchObject({ speedKnots: 2, observedAt: 3000 })
    expect(add(4, 0)).toMatchObject({ speedKnots: 0, courseDegrees: null })
  })

  it('keeps scalar speed and estimates COG from positions with iPhone uncertainty', () => {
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
      estimator.add(fix(second, north * 1.5 / 1.943844, options), NO_TACTICAL_HEADING, second * 1000)
    for (let second = 0; second <= 16; second++) add(second, second)
    expect(add(17, 1000)).toMatchObject({ speedKnots: 1.5, courseDegrees: null })
    expect(add(18, 18)).toMatchObject({ courseDegrees: 0 })
    expect(add(19, 18)).toMatchObject({ courseDegrees: null })
    expect(add(21, 18)).toMatchObject({ speedKnots: 1.5, courseDegrees: null })
    for (let second = 22; second <= 84; second++) {
      expect(add(second, 18, { courseDegrees: null })).toMatchObject({ timestamp: second * 1000, courseDegrees: null })
    }
  })

  it('damps native speed oscillation but retains a bias when displacement is too uncertain to override it', () => {
    const truth = 3
    for (const bias of [0, 0.55]) {
      const estimator = new GpsMotionEstimator()
      let display: SailingSpeedState | null = null
      const speeds: number[] = []
      for (let second = 0; second <= 60; second++) {
        const observation = estimator.add(fix(second, second * truth / 1.943844, {
          speedKnots: truth + bias + (second % 2 ? 0.55 : -0.55),
          speedAccuracyMetersPerSecond: 0.1,
        }), NO_TACTICAL_HEADING, second * 1000)?.scalarSpeed
        expect(observation?.source).toBe('native')
        display = updateSailingSpeed(display, observation!.speedKnots, observation!.observedAt)
        if (second > 30) speeds.push(display!.speed)
      }
      expect(speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length).toBeCloseTo(truth + bias, 3)
      expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThan(0.3)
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

import { describe, expect, it } from 'vitest'
import { StartMotionEstimator } from './startMotion'
import type { LiveGpsReading } from '../types'

function fix(t: number, x: number, y: number, speed = 3, course: number | null = 0): LiveGpsReading {
  return { timestamp: t, longitude: x / 111320, latitude: y / 111320, accuracyMeters: 1,
    speedKnots: speed, courseDegrees: course, courseReliable: true,
    speedAccuracyMetersPerSecond: 0.1, courseAccuracyDegrees: 5, status: 'watching', error: null }
}

describe('start-specific motion', () => {
  it('takes a single current native vector with usable reported quality', () => {
    const estimator = new StartMotionEstimator()
    expect(estimator.add(fix(1000, 0, 0, 1.5))).toMatchObject({ speedKnots: 1.5, courseDegrees: 0, approximate: false })
  })

  it('invalidates between fixes, rejects frozen pre-turn COG and accepts fresh post-turn COG immediately', () => {
    const estimator = new StartMotionEstimator()
    estimator.add(fix(1000, 0, 0, 1.5))
    expect(estimator.observeHeading({ degrees: 350, timestamp: 1000 }, 1000)).toBe(false)
    expect(estimator.observeHeading({ degrees: 80, timestamp: 1250 }, 1250)).toBe(false)
    expect(estimator.observeHeading({ degrees: 80, timestamp: 1500 }, 1500)).toBe(true)
    expect(estimator.add({ ...fix(1900, 0.5, 0, 1.5), accuracyMeters: 8 })?.courseDegrees).toBeNull()
    expect(estimator.add(fix(2000, 0.6, 0, 1.5))?.courseDegrees).toBeNull()
    expect(estimator.add(fix(3000, 1.4, 0, 1.5, 90))).toMatchObject({ courseDegrees: 90, speedKnots: 1.5, approximate: true })
  })

  it('uses a short supported position vector when native COG or both accuracies are unusable', () => {
    const estimator = new StartMotionEstimator()
    const quality = { speedAccuracyMetersPerSecond: 1.18, courseAccuracyDegrees: 42 }
    estimator.add({ ...fix(1000, 0, 0), ...quality })
    expect(estimator.add({ ...fix(2000, 0, 2), ...quality })).toMatchObject({ courseDegrees: 0, approximate: true })
    expect(estimator.add({ ...fix(3000, 0, 4, 3, null), ...quality })).toMatchObject({ courseDegrees: 0, approximate: true })
  })

  it('marks unknown-quality native motion approximate only with short position corroboration', () => {
    const estimator = new StartMotionEstimator()
    const unknown = { speedAccuracyMetersPerSecond: undefined, courseAccuracyDegrees: undefined }
    expect(estimator.add({ ...fix(1000, 0, 0), ...unknown })?.courseDegrees).toBeNull()
    expect(estimator.add({ ...fix(2000, 0, 1.5), ...unknown })).toMatchObject({ speedKnots: 3, courseDegrees: 0, approximate: true })
  })

  it('clears for stationary fixes, large position jumps and insufficient evidence after a gap', () => {
    const estimator = new StartMotionEstimator()
    estimator.add(fix(1000, 0, 0))
    expect(estimator.add(fix(2000, 0, 0))?.courseDegrees).toBeNull()
    expect(estimator.add(fix(3000, 200, 200))).toBeNull()
    expect(estimator.add(fix(8000, 200, 200, 3, null))?.courseDegrees).toBeNull()
  })

  it('prefers well-supported deceleration below the TTL speed floor over older displacement', () => {
    const estimator = new StartMotionEstimator()
    estimator.add(fix(1000, 0, 0, 6))
    estimator.add(fix(2000, 0, 3, 6))
    expect(estimator.add(fix(3000, 0, 4.5, 0.3))).toMatchObject({ speedKnots: 0.3, courseDegrees: null })
  })

  it('withholds a course spike that conflicts with the latest credible displacement', () => {
    const estimator = new StartMotionEstimator()
    estimator.add(fix(1000, 0, 0, 6))
    expect(estimator.add(fix(2000, 0, 3, 6, 90))?.courseDegrees).toBeNull()
    expect(estimator.add(fix(3000, 0, 6, 6, 0))?.courseDegrees).toBe(0)
  })
})

describe('adaptive Start position course', () => {
  it('recovers approximate course without native COG using a longer baseline', () => {
    const estimator = new StartMotionEstimator()
    let last
    for (let second = 0; second <= 18; second++) {
      last = estimator.add({ ...fix(second * 1000, 0, second, 2, null), accuracyMeters: 5 })
    }
    expect(last).toMatchObject({ courseDegrees: 0, speedKnots: 2, approximate: true })
  })

  it('does not project a stationary position with missing COG', () => {
    const estimator = new StartMotionEstimator()
    for (let second = 0; second <= 20; second++) {
      expect(estimator.add({ ...fix(second * 1000, 0, 0, 0, null), accuracyMeters: 5 })?.courseDegrees).toBeNull()
    }
  })
})

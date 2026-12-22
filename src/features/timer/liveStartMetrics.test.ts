import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calculateLiveStartMetrics } from './liveStartMetrics'
import { KNOTS_TO_METERS_PER_SECOND } from '../../domain/startLine'
import { StartMotionEstimator, type StartMotionEstimate } from '../../domain/startMotion'
import type { LiveGpsReading } from '../../types'

const now = 100_000
const point = (east: number, north: number) => ({ latitude: north / 111320, longitude: east / 111320, quality: 'good' as const })
const gps: LiveGpsReading = { ...point(0, 0), status: 'watching', error: null, accuracyMeters: 3,
  speedKnots: 2 / KNOTS_TO_METERS_PER_SECOND, courseDegrees: 0, courseReliable: true, timestamp: now }
const motion: StartMotionEstimate = { timestamp: now, speedKnots: gps.speedKnots, courseDegrees: 0,
  speedError: 0.05, courseError: 2, approximate: false }
const input = { startA: point(-10, 20), startB: point(10, 20), countdownSeconds: 60, phoneToBowMeters: 0 }
const calculate = (raw = gps, estimate: StartMotionEstimate | null = motion, changes = {}) =>
  calculateLiveStartMetrics({ ...input, ...changes }, raw, estimate, now)
const unavailable = { ttlSeconds: null, burnSeconds: null, approximate: false }

describe('live TTL and BURN projection', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now) })
  afterEach(() => vi.useRealTimers())

  it('uses GPS at zero offset and preserves signed countdown math', () => {
    expect(calculate()).toEqual({ ttlSeconds: 10, burnSeconds: 50, approximate: false, status: null })
    expect(calculate(gps, motion, { countdownSeconds: 5 }).burnSeconds).toBe(-5)
  })

  it('requires fresh HDG for positive bow compensation', () => {
    expect(calculate(gps, motion, { phoneToBowMeters: 4 })).toMatchObject({ ...unavailable, status: 'heading_unavailable' })
    expect(calculate(gps, motion, { phoneToBowMeters: 4, heading: { degrees: 0, timestamp: now - 1501 } })).toMatchObject(unavailable)
    expect(calculate(gps, motion, { phoneToBowMeters: 4, heading: { degrees: 0, timestamp: now } })).toMatchObject({ ttlSeconds: 8, burnSeconds: 52 })
  })

  it.each([null, -1, 8.01, NaN, Infinity])('withholds poor or invalid GPS accuracy %s', accuracyMeters => {
    expect(calculate({ ...gps, accuracyMeters })).toMatchObject({ ...unavailable, status: 'gps_unreliable' })
  })

  it.each([null, now - 5001, now + 1, NaN])('withholds missing, stale or future GPS time %s', timestamp => {
    expect(calculate({ ...gps, timestamp })).toMatchObject({ ...unavailable, status: 'gps_missing' })
  })

  it.each([5.01, 6, 8])('shows approximate live crossing at %s m', accuracyMeters => {
    expect(calculate({ ...gps, accuracyMeters })).toMatchObject({
      ttlSeconds: 10, burnSeconds: 50, approximate: true,
    })
  })

  it('accepts the existing accuracy and age limits with the estimated indicator', () => {
    const timestamp = now - 5000
    expect(calculate({ ...gps, timestamp, accuracyMeters: 5 }, { ...motion, timestamp })).toMatchObject({
      ttlSeconds: 10, burnSeconds: 50, approximate: true,
    })
  })

  it('withholds old evidence and separates unavailable speed, course and low speed', () => {
    expect(calculate(gps, { ...motion, timestamp: now - 1 })).toMatchObject({ ...unavailable, status: 'speed_unavailable' })
    expect(calculate(gps, null)).toMatchObject({ ...unavailable, status: 'speed_unavailable' })
    expect(calculate(gps, { ...motion, courseDegrees: null })).toMatchObject({ ...unavailable, status: 'course_unavailable' })
    expect(calculate(gps, { ...motion, speedKnots: 0.5 })).toMatchObject({ ...unavailable, status: 'speed_too_low' })
  })

  it.each([90, 180, 45])('preserves finite projection for parallel, away and outside courses %s', courseDegrees => {
    expect(calculate(gps, { ...motion, courseDegrees })).toMatchObject({ ...unavailable, status: 'outside_line' })
  })

  it('uses the 80 m finite segment with a bow offset after rejecting pre-turn course', () => {
    const estimator = new StartMotionEstimator()
    const heading = { degrees: 0, timestamp: now }
    const line = { startA: point(-40, 30), startB: point(40, 30), phoneToBowMeters: 4, heading }
    const fix = (timestamp: number, x: number, courseDegrees: number): LiveGpsReading => ({
      ...gps, ...point(x, 0), timestamp, courseDegrees, speedAccuracyMetersPerSecond: 0.1, courseAccuracyDegrees: 5,
    })
    estimator.add(fix(now - 3000, 0, 90))
    estimator.observeHeading({ degrees: 90, timestamp: now - 3000 }, now - 3000)
    estimator.observeHeading({ degrees: 0, timestamp: now - 2200 }, now - 2200)
    expect(estimator.observeHeading({ degrees: 0, timestamp: now - 1900 }, now - 1900)).toBe(true)
    const stale = fix(now - 1000, 2, 90)
    expect(calculate(stale, estimator.add(stale), line)).toMatchObject({ ...unavailable, status: 'course_unavailable' })
    const recovered = { ...fix(now, 2, 0), ...point(2, 2), accuracyMeters: 6 }
    expect(calculate(recovered, estimator.add(recovered), line)).toMatchObject({ ttlSeconds: 12, burnSeconds: 48, approximate: true })
    expect(calculate({ ...recovered, ...point(41, 0) }, motion, line)).toMatchObject({ ...unavailable, status: 'outside_line' })
  })

  it('marks a projected crossing of a 2.31 m segment approximate with meter-scale uncertainty', () => {
    const line = { startA: point(-1.155, 20), startB: point(1.155, 20) }
    const preciseMotion = { ...motion, courseError: 0 }
    expect(calculate({ ...gps, accuracyMeters: 1 }, preciseMotion, line)).toMatchObject({ approximate: false })
    expect(calculate(gps, preciseMotion, line)).toMatchObject({ ttlSeconds: 10, burnSeconds: 50, approximate: true })
  })

  it('shows approximate time near an endpoint or when the motion source is uncertain', () => {
    expect(calculate({ ...gps, ...point(9.9, 0) }, { ...motion, courseError: 12 })).toMatchObject({ ttlSeconds: 10, approximate: true })
    expect(calculate(gps, { ...motion, approximate: true })).toMatchObject({ ttlSeconds: 10, approximate: true })
  })
})

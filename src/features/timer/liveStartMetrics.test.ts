import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calculateLiveStartMetrics } from './liveStartMetrics'
import { createGpsCourseFusionState, fuseGpsCourseDegrees } from '../../domain/gpsCourse'
import { KNOTS_TO_METERS_PER_SECOND } from '../../domain/startLine'
import type { FilteredGpsReading, LiveGpsReading } from '../../types'

const now = 100_000
const point = (east: number, north: number) => ({ latitude: north / 111320, longitude: east / 111320, quality: 'good' as const })
const gps: LiveGpsReading = { ...point(0, 0), status: 'watching', error: null, accuracyMeters: 3,
  speedKnots: 2 / KNOTS_TO_METERS_PER_SECOND, courseDegrees: 0, courseReliable: true, timestamp: now }
const filtered: FilteredGpsReading = { ...gps, nativeCourseDegrees: 0, positionCourseDegrees: 0, fusedCourseDegrees: 0,
  nativeSpeedKnots: gps.speedKnots, positionSpeedKnots: gps.speedKnots, fusedSpeedKnots: gps.speedKnots,
  displayCourseDegrees: 0, presentationTimestamp: now, sampleCount: 4 }
const input = { startA: point(-10, 20), startB: point(10, 20), countdownSeconds: 60, phoneToBowMeters: 0 }
const calculate = (raw = gps, motion = filtered, changes = {}) => calculateLiveStartMetrics({ ...input, ...changes }, raw, motion, now)
const unavailable = { ttlSeconds: null, burnSeconds: null }

describe('live TTL/BURN availability', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now) })
  afterEach(() => vi.useRealTimers())
  it('uses GPS alone at zero offset, and computes BURN from the current countdown', () => {
    expect(calculate()).toEqual({ ttlSeconds: 10, burnSeconds: 50, status: null })
    expect(calculate(gps, filtered, { countdownSeconds: 59 }).burnSeconds).toBe(49)
    expect(calculate(gps, filtered, { countdownSeconds: 5 }).burnSeconds).toBe(-5)
  })
  it('requires fresh HDG only for a positive bow offset', () => {
    expect(calculate(gps, filtered, { phoneToBowMeters: 4 })).toMatchObject({ ...unavailable, status: 'heading_unavailable' })
    expect(calculate(gps, filtered, { phoneToBowMeters: 4, heading: { degrees: 0, timestamp: now - 1501 } })).toMatchObject(unavailable)
    expect(calculate(gps, filtered, { phoneToBowMeters: 4, heading: { degrees: 0, timestamp: now } })).toMatchObject({ ttlSeconds: 8, burnSeconds: 52 })
  })
  it.each([null, -1, 5.01, NaN, Infinity])('withholds poor/invalid GPS accuracy %s', accuracyMeters => {
    expect(calculate({ ...gps, accuracyMeters })).toMatchObject(unavailable)
  })
  it('distinguishes unavailable course, unavailable speed and a finite-line miss', () => {
    expect(calculate(gps, { ...filtered, courseDegrees: null, courseReliable: false }).status).toBe('course_unavailable')
    expect(calculate(gps, { ...filtered, fusedSpeedKnots: null }).status).toBe('speed_unavailable')
    expect(calculate(gps, { ...filtered, speedKnots: 0.5, fusedSpeedKnots: 0.5 }).status).toBe('speed_too_low')
    expect(calculate(gps, { ...filtered, courseDegrees: 180, positionCourseDegrees: 180, nativeCourseDegrees: 180 }).status).toBe('outside_line')
  })
  it('accepts the existing 5 m boundary', () => {
    expect(calculate({ ...gps, accuracyMeters: 5 }).ttlSeconds).toBe(10)
  })
  it.each([null, now - 5001, now + 1, NaN])('withholds missing/stale/future position time %s', timestamp => {
    expect(calculate({ ...gps, timestamp })).toMatchObject(unavailable)
  })
  it('accepts current supported GPS/COG at the existing five-second boundary', () => {
    const timestamp = now - 5000
    expect(calculate({ ...gps, timestamp }, { ...filtered, timestamp, presentationTimestamp: timestamp }).ttlSeconds).toBe(10)
    expect(calculate(gps, { ...filtered, speedKnots: 1.49, courseReliable: false })).toMatchObject(unavailable)
  })
  it('rejects stale COG and a fresh raw fix paired with an older filtered result', () => {
    expect(calculate(gps, { ...filtered, timestamp: now - 5001, presentationTimestamp: now - 5001 })).toMatchObject(unavailable)
    expect(calculate(gps, { ...filtered, presentationTimestamp: now - 1000 })).toMatchObject(unavailable)
    expect(calculate(gps, { ...filtered, timestamp: null })).toMatchObject(unavailable)
  })
  it('rejects unreliable, unsupported cached or conflicting COG instead of holding TTL', () => {
    for (const change of [{ courseReliable: false }, { courseDegrees: null }, { courseDegrees: NaN },
      { nativeCourseDegrees: null, positionCourseDegrees: null }, { nativeCourseDegrees: 90, positionCourseDegrees: 90 },
      { fusedSpeedKnots: null }]) expect(calculate(gps, { ...filtered, ...change })).toMatchObject(unavailable)
    // Missing or poor independent position evidence cannot veto valid native COG.
    expect(calculate(gps, { ...filtered, positionCourseDegrees: null }).ttlSeconds).toBe(10)
    expect(calculate(gps, { ...filtered, accuracyMeters: 26 }).ttlSeconds).toBe(10)
    expect(calculate().ttlSeconds).toBe(10)
  })
  it('withholds conflict then restores after the existing three-observation position override', () => {
    const fusion = createGpsCourseFusionState()
    const ttls = [1, 2, 3].map(() => {
      const courseDegrees = fuseGpsCourseDegrees(0, 90, 4, fusion)
      const positionCourseDegrees = 90
      const timestamp = now - 4000
      return calculate({ ...gps, timestamp, courseDegrees: 0 }, { ...filtered, courseDegrees, nativeCourseDegrees: 0,
        positionCourseDegrees, timestamp, presentationTimestamp: timestamp }).ttlSeconds
    })
    expect(ttls).toEqual([null, null, null])
    const timestamp = now - 4000
    const recoveryLine = { startA: point(40, -10), startB: point(40, 10) }
    const accepted = calculate({ ...gps, timestamp, courseDegrees: 90, latitude: 0.00004, longitude: 0.00004 }, {
      ...filtered, timestamp, presentationTimestamp: timestamp, accuracyMeters: 20,
      courseReliable: true, nativeCourseDegrees: 0, positionCourseDegrees: 90, courseDegrees: 90, fusedCourseDegrees: 90,
    }, recoveryLine)
    expect(accepted.ttlSeconds).not.toBeNull()
    expect(accepted.burnSeconds).toBe(60 - accepted.ttlSeconds!)
  })
  it.each([
    ['wraparound agreement', 359, 1, 0],
    ['exact 15-degree boundary', 0, 15, 0],
  ])('accepts %s', (_label, native, position, fused) => {
    const timestamp = now - 4000
    expect(calculate({ ...gps, timestamp, courseDegrees: native }, { ...filtered, timestamp, presentationTimestamp: timestamp,
      nativeCourseDegrees: native, positionCourseDegrees: position, courseDegrees: fused, fusedCourseDegrees: fused }).ttlSeconds).toBe(10)
  })
  it('rejects conflict just beyond the existing 15-degree threshold', () => {
    const timestamp = now - 4000
    expect(calculate({ ...gps, timestamp }, { ...filtered, timestamp, presentationTimestamp: timestamp,
      nativeCourseDegrees: 0, positionCourseDegrees: 15.01, courseDegrees: 0, fusedCourseDegrees: 0 }).ttlSeconds).toBeNull()
  })
  it.each([null, -1, 0, 0.99, NaN])('withholds low or missing speed %s', speedKnots => {
    expect(calculate(gps, { ...filtered, speedKnots })).toMatchObject(unavailable)
  })
  it.each([90, 180, 45])('withholds parallel, away or outside-segment approach %s', courseDegrees => {
    expect(calculate(gps, { ...filtered, courseDegrees, nativeCourseDegrees: courseDegrees })).toMatchObject(unavailable)
  })
  it('withholds missing A/B and recomputes after a turn or quality fluctuation', () => {
    expect(calculate(gps, filtered, { startA: null })).toMatchObject(unavailable)
    expect(calculate(gps, filtered, { startB: null })).toMatchObject(unavailable)
    expect(calculate().ttlSeconds).toBe(10)
    expect(calculate({ ...gps, accuracyMeters: 6 })).toMatchObject(unavailable)
    expect(calculate(gps, { ...filtered, courseDegrees: 180, nativeCourseDegrees: 180 })).toMatchObject(unavailable)
    expect(calculate({ ...gps, ...point(0, 4) }, filtered, { countdownSeconds: 57 })).toMatchObject({ ttlSeconds: 8, burnSeconds: 49 })
  })
})

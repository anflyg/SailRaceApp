import { describe, expect, it, vi } from 'vitest'
import { currentVmg } from './vmgDisplay'
import type { CourseState, FilteredGpsReading } from '../../types'

const now = Date.now()
const wind: CourseState = { points: { startA: null, startB: null, kryss1: null, lans1: null }, windHeadingDegrees: 0,
  windMeasurement: { headingDegrees: 0, selectedHeadingDegrees: 0, selectedHeadingSource: 'back-vector-row',
    qualityModel: 'core-motion-v1', sampleCount: 40, referenceFrame: 'true-north', quality: 'good',
    accuracyDegrees: 2, spreadDegrees: 1, nativeDebug: null } }
const gps: FilteredGpsReading = { status: 'watching', error: null, latitude: 0, longitude: 0, accuracyMeters: 3,
  speedKnots: 1.5, courseDegrees: 0, courseReliable: true, vmgCourseReliable: true, timestamp: now,
  nativeSpeedKnots: 4, positionSpeedKnots: 1.5, fusedSpeedKnots: 1.5, nativeCourseDegrees: 15,
  positionCourseDegrees: 0, fusedCourseDegrees: 0, displayCourseDegrees: 0, presentationTimestamp: now, sampleCount: 12 }

describe('current VMG', () => {
  it('projects the displayed SOG with both signs', () => {
    expect(currentVmg(wind, gps, null)).toBe(1.5)
    expect(currentVmg(wind, { ...gps, courseDegrees: 180 }, null)).toBe(-1.5)
  })

  it('requires current supported motion even when a live reference is available', () => {
    expect(currentVmg(wind, { ...gps, vmgCourseReliable: false }, null, { value: 1.5 })).toBeNull()
    expect(currentVmg(wind, { ...gps, presentationTimestamp: now - 1 }, null)).toBeNull()
    vi.useFakeTimers()
    try {
      vi.setSystemTime(now + 5001)
      expect(currentVmg(wind, gps, null)).toBeNull()
    } finally { vi.useRealTimers() }
  })
})

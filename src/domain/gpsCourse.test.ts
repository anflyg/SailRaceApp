import { describe, expect, it } from 'vitest'
import { calculatePositionCourseDegrees, createGpsCourseFusionState, fuseGpsCourseDegrees, supportedPositionCourseDegrees, updateVmgCourseEvidence } from './gpsCourse'

const position = (latitude: number, longitude: number, timestamp: number, accuracyMeters = 2) => ({ latitude, longitude, timestamp, accuracyMeters })

describe('GPS course recovery', () => {
  it('derives a moving course and breaks a stale native course after consistent evidence', () => {
    const state = createGpsCourseFusionState()
    const first = position(59.3, 18, 0)
    const second = position(59.30002, 18.00002, 4000)
    const positionCourse = calculatePositionCourseDegrees(first, second, 4.5)
    expect(positionCourse).toBeCloseTo(27, 0)
    expect(fuseGpsCourseDegrees(310, positionCourse, 4.5, state)).toBe(310)
    expect(fuseGpsCourseDegrees(310, positionCourse, 4.5, state)).toBe(310)
    expect(fuseGpsCourseDegrees(310, positionCourse, 4.5, state)).toBeCloseTo(positionCourse!, 5)
  })

  it('rejects a single position outlier and a native spike', () => {
    const state = createGpsCourseFusionState()
    expect(fuseGpsCourseDegrees(45, null, 4.5, state)).toBe(45)
    expect(fuseGpsCourseDegrees(45, 220, 4.5, state)).toBe(45)
    expect(fuseGpsCourseDegrees(200, null, 4.5, state)).toBe(45)
  })

  it('handles wraparound and resets disagreement evidence on agreement', () => {
    const state = createGpsCourseFusionState()
    expect(fuseGpsCourseDegrees(359, 1, 4.5, state)).toBe(359)
    expect(fuseGpsCourseDegrees(359, 1, 4.5, state)).toBe(359)
    expect(fuseGpsCourseDegrees(1, 359, 4.5, state)).toBe(1)
  })

  it.each([
    ['low speed', 0.5, 4],
    ['poor accuracy', 4.5, 30],
  ])('rejects %s position course', (_label, speed, accuracy) => {
    expect(calculatePositionCourseDegrees(position(59.3, 18, 0), position(59.3001, 18, 4000, accuracy), speed)).toBeNull()
  })
})

describe('VMG course evidence', () => {
  it('withholds a repeated native course when fresh positions do not establish displacement', () => {
    const evidence = { supportedAt: null, supportedCourse: null }
    for (let seconds = 4; seconds <= 80; seconds++) {
      const derived = supportedPositionCourseDegrees(position(0, 0, (seconds - 4) * 1000), position(0, 0, seconds * 1000))
      expect(derived).toBeNull()
      expect(updateVmgCourseEvidence(evidence, seconds * 1000, 327.4, derived)).toBe(false)
    }
  })

  it('withholds a materially wrong course and resumes after consistent displacement overrides it', () => {
    const fusion = createGpsCourseFusionState()
    const evidence = { supportedAt: null, supportedCourse: null }
    const previous = position(0, 0, 0)
    const current = position(-0.00004, -0.00003, 4000)
    const displacement = supportedPositionCourseDegrees(previous, current)!
    expect(displacement).toBeGreaterThan(210)
    expect(displacement).toBeLessThan(220)
    for (let i = 1; i <= 3; i++) {
      const fused = fuseGpsCourseDegrees(81, displacement, 4.5, fusion)
      expect(updateVmgCourseEvidence(evidence, i * 1000, fused, displacement)).toBe(i === 3)
    }
  })

  it('accepts circular agreement, expires unsupported evidence, and rejects a turn while sources disagree', () => {
    const evidence = { supportedAt: null, supportedCourse: null }
    expect(updateVmgCourseEvidence(evidence, 1000, 359, 1)).toBe(true)
    expect(updateVmgCourseEvidence(evidence, 2000, 90, null)).toBe(false)
    expect(updateVmgCourseEvidence(evidence, 6000, 1, null)).toBe(true)
    expect(updateVmgCourseEvidence(evidence, 6001, 1, null)).toBe(false)
    expect(updateVmgCourseEvidence(evidence, 7000, 359, 90)).toBe(false)
    expect(updateVmgCourseEvidence(evidence, 8000, 90, 90)).toBe(true)
  })
})

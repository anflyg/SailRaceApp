import { describe, expect, it } from 'vitest'
import { RaceVmgWind } from '../domain/raceVmgWind'
import { StartMotionEstimator } from '../domain/startMotion'
import { shortestAngleDeltaDegrees } from '../domain/angles'
import { calculateLiveStartMetrics } from '../features/timer/liveStartMetrics'
import type { FilteredGpsReading, LiveGpsReading } from '../types'
import { FULL_RACE_CONFIG, FULL_RACE_DURATION_SECONDS, fullRaceCourse, fullRaceFinishLine } from './fullRace'
import { createSailingSimulator, sampleToGpsPosition } from './sailingSimulator'
import { gpsReadingFromPosition } from '../hooks/useLiveGps'

function samples() {
  const sim = createSailingSimulator({ ...FULL_RACE_CONFIG, startTimestamp: 1_000_000 })
  return Array.from({ length: FULL_RACE_DURATION_SECONDS }, () => sim.step())
}
function filtered(raw: LiveGpsReading): FilteredGpsReading {
  return { ...raw, vmgCourseReliable: true, nativeCourseDegrees: raw.courseDegrees, positionCourseDegrees: raw.courseDegrees,
    fusedCourseDegrees: raw.courseDegrees, nativeSpeedKnots: raw.speedKnots, positionSpeedKnots: raw.speedKnots,
    fusedSpeedKnots: raw.speedKnots, displayCourseDegrees: raw.courseDegrees, presentationTimestamp: raw.timestamp, sampleCount: 4 }
}

describe('full race track', () => {
  it('is deterministic, crosses the line at the gun, and produces TTL and burn', () => {
    const track = samples()
    expect(track).toEqual(samples())
    const course = fullRaceCourse()
    const lineY = course.points.startA!.latitude
    expect(track[58].latitude).toBeLessThan(lineY)
    expect(track[59].latitude).toBeCloseTo(lineY, 12)
    expect(track[60].latitude).toBeGreaterThan(lineY)
    const sample = track[29]
    const raw = gpsReadingFromPosition(sampleToGpsPosition(sample), 'watching')
    const input = { startA: course.points.startA, startB: course.points.startB, countdownSeconds: 30, phoneToBowMeters: 0 }
    const motion = new StartMotionEstimator().add(raw)
    const result = calculateLiveStartMetrics(input, raw, motion, sample.timestamp)
    expect(result.ttlSeconds).not.toBeNull()
    expect(result.burnSeconds).toBe(30 - result.ttlSeconds!)
    expect(calculateLiveStartMetrics(input, raw, { ...motion!, courseDegrees: 180 }, sample.timestamp).ttlSeconds).toBeNull()
    expect(calculateLiveStartMetrics(input, raw, motion, sample.timestamp).ttlSeconds).not.toBeNull()
  })
  it('executes two tacks, one gybe and continuous speed and heading transitions', () => {
    const track = samples()
    const heading = (second: number) => track[second - 1].targetCourseDegrees
    expect([heading(100), heading(190), heading(270), heading(360), heading(450), heading(540)]).toEqual([45, 315, 45, 135, 225, 315])
    expect(Math.max(...track.slice(1).map((s, i) => Math.abs(shortestAngleDeltaDegrees(s.targetCourseDegrees, track[i].targetCourseDegrees))))).toBeLessThanOrEqual(7.5)
    expect(Math.max(...track.map(s => s.targetSpeedKnots)) - Math.min(...track.map(s => s.targetSpeedKnots))).toBeGreaterThan(2)
    expect(track[155].targetSpeedKnots).toBeLessThan(track[140].targetSpeedKnots)
    expect(track[169].targetSpeedKnots).toBeGreaterThan(track[155].targetSpeedKnots)
  })
  it('passes close to each mark during a turn and finishes after the leeward leg', () => {
    const track = samples(), course = fullRaceCourse()
    const distance = (second: number, mark: NonNullable<typeof course.points.kryss1>) => Math.hypot((track[second - 1].latitude - mark.latitude) * 111320, (track[second - 1].longitude - mark.longitude) * 111320)
    expect(distance(320, course.points.kryss1!)).toBeLessThan(35)
    expect(distance(495, course.points.lans1!)).toBeLessThan(35)
    for (const [second, mark] of [[310, course.points.kryss1!], [330, course.points.kryss1!], [485, course.points.lans1!], [505, course.points.lans1!]] as const) {
      expect(distance(second, mark)).toBeGreaterThan(20)
      expect(distance(second, mark)).toBeLessThan(50)
    }
    expect(track[309].targetCourseDegrees).toBe(45)
    expect(track[329].targetCourseDegrees).toBe(135)
    expect(track[484].targetCourseDegrees).toBe(225)
    expect(track[504].targetCourseDegrees).toBe(315)
    expect(track.at(-1)!.elapsedTimeSeconds).toBe(FULL_RACE_DURATION_SECONDS)
    const finish = fullRaceFinishLine()
    const side = (latitude: number, longitude: number) => (finish.b.longitude - finish.a.longitude) * (latitude - finish.a.latitude) - (finish.b.latitude - finish.a.latitude) * (longitude - finish.a.longitude)
    expect(side(track[568].latitude, track[568].longitude)).toBeLessThan(0)
    expect(Math.abs(side(track[569].latitude, track[569].longitude))).toBeLessThan(1e-14)
  })
  it('establishes VMG after the real 5+30 second gate and invalidates at finish', () => {
    const track = samples(), course = fullRaceCourse(), runtime = new RaceVmgWind()
    const gun = track[59].timestamp
    runtime.begin('synthetic', 'local', gun, course, gun)
    for (const sample of track.slice(59, 145)) runtime.step('synthetic', 'local', course, { degrees: sample.targetCourseDegrees, timestamp: sample.timestamp }, 90, sample.timestamp)
    expect(runtime.acceptedReferences).toBeGreaterThanOrEqual(1)
    const raw = gpsReadingFromPosition(sampleToGpsPosition(track[144]), 'watching')
    expect(runtime.liveVmg('synthetic', 'local', course, filtered(raw), raw.timestamp!)).not.toBeNull()
    runtime.invalidate()
    expect(runtime.liveVmg('synthetic', 'local', course, filtered(raw), raw.timestamp!)).toBeNull()
  })
})

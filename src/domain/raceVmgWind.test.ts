import { describe, expect, it } from 'vitest'
import { RaceVmgWind, localRaceVmgEnabled, raceVmgOwnerContext } from './raceVmgWind'
import { createWindInstrumentState, stepWindInstrument } from './windShiftInstrument'
import type { CourseState, FilteredGpsReading } from '../types'

const course = (wind = 180): CourseState => ({
  points: { startA: null, startB: null, kryss1: null, lans1: null }, windHeadingDegrees: wind,
  windMeasurement: { headingDegrees: wind, selectedHeadingDegrees: wind, selectedHeadingSource: 'back-vector-row',
    qualityModel: 'core-motion-v1', sampleCount: 40, referenceFrame: 'true-north', quality: 'good',
    accuracyDegrees: 2, spreadDegrees: 1, nativeDebug: null },
})
const noWind = { ...course(), windHeadingDegrees: null, windMeasurement: undefined }
const gps = (time: number, cog = 180): FilteredGpsReading => ({
  status: 'watching', error: null, latitude: null, longitude: null, accuracyMeters: 2,
  speedKnots: 6, courseDegrees: cog, courseReliable: true, vmgCourseReliable: true, timestamp: time,
  nativeCourseDegrees: cog, positionCourseDegrees: cog, fusedCourseDegrees: cog,
  nativeSpeedKnots: 6, positionSpeedKnots: 6, fusedSpeedKnots: 6,
  sampleCount: 1, displayCourseDegrees: cog, presentationTimestamp: time,
})
function fixture(wind = 180) {
  const runtime = new RaceVmgWind()
  const origin = course(wind)
  runtime.begin('race-a', 'local', 1000, origin, 1000)
  const step = (time: number, hdg: number | null, alpha = 90, current = origin) =>
    runtime.step('race-a', 'local', current, { degrees: hdg, timestamp: time }, alpha, time)
  const feed = (from: number, to: number, hdg: number, alpha = 90) => {
    for (let t = from; t <= to; t += 1000) step(t, hdg, alpha)
  }
  return { runtime, origin, step, feed }
}

describe('race-scoped VMG wind', () => {
  it.each([[145, 190], [235, 190], [359, 44], [1, 316]])('accepts circular mean HDG %s as %s on either tack', (hdg, expected) => {
    const wind = hdg === 359 ? 45 : hdg === 1 ? 315 : 180
    const f = fixture(wind)
    f.feed(1000, 35000, hdg)
    expect(f.runtime.wvmg).toBe(wind)
    f.step(36000, hdg)
    expect(f.runtime.wvmg).toBeCloseTo(expected)
    expect(f.runtime.w0).toBe(wind)
    f.feed(37000, 45000, hdg + 2 >= 360 ? hdg - 2 : hdg + 2)
    expect(f.runtime.wvmg).toBeCloseTo(expected)
    expect(f.runtime.acceptedReferences).toBe(1)
  })

  it.each([[135, -5], [135, 5], [225, -5], [225, 5]])(
    'accepts successive %s° tack heading shifts of %s° and leaves the tactical dot reference in place',
    (hdg, shift) => {
      const { runtime, origin, feed } = fixture()
      feed(1000, 36000, hdg)
      let tactical = createWindInstrumentState()
      for (let t = 1000; t <= 144000; t += 1000) {
        const shiftCount = t <= 36000 ? 0 : Math.floor((t - 37000) / 36000) + 1
        const shifted = hdg + shiftCount * shift
        if (shiftCount) runtime.step('race-a', 'local', origin, { degrees: shifted, timestamp: t }, 90, t, gps(t, shifted))
        tactical = stepWindInstrument(tactical, {
          nowMs: t, timestamp: t, courseDegrees: shifted, courseReliable: true,
          windHeadingDegrees: 180, windReferenceFrame: 'true-north', alphaDegrees: 90, startGunTimeMs: 1000,
        }).state
        const acceptedCount = Math.floor(t / 36000)
        expect(runtime.wvmg).toBeCloseTo(180 + Math.max(0, acceptedCount - 1) * shift)
        if (t % 36000 === 0) {
          expect(runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 180 + (acceptedCount - 1) * shift })
          expect(runtime.liveVmg('race-a', 'local', origin, gps(t, shifted), t, 4)).toBeCloseTo(4 / Math.sqrt(2))
          expect(tactical.lockedCourseReferenceDegrees).toBeCloseTo(hdg)
        }
      }
      expect(runtime.acceptedReferences).toBe(4)
      expect(tactical.indicatorDotCount).toBeGreaterThan(0)
    },
  )

  it.each([135, 225].flatMap(hdg => [-30, -20, -15, -10, 10, 15, 20, 30].map(shift => [hdg, shift])))(
    'checks sustained %s heading with shift %s under maneuver gates', (hdg, shift) => {
      const { runtime, origin, feed } = fixture()
      feed(1000, 36000, hdg)
      for (let t = 37000; t <= 72000; t += 1000)
        runtime.step('race-a', 'local', origin, { degrees: hdg + shift, timestamp: t }, 90, t, gps(t, hdg + shift))
      expect(runtime.wvmg).toBeCloseTo(180 + shift)
    })

  it.each([135, 225])('accepts successive shifts beyond 35 degrees from W0 on heading %s', hdg => {
    const { runtime, origin, feed } = fixture()
    feed(1000, 36000, hdg)
    const direction = hdg === 135 ? -1 : 1
    for (let n = 1; n <= 4; n++)
      for (let t = 36000 * n + 1000; t <= 36000 * (n + 1); t += 1000)
        runtime.step('race-a', 'local', origin, { degrees: hdg + n * direction * 10, timestamp: t }, 90, t, gps(t, hdg + n * direction * 10))
    expect(runtime.wvmg).toBeCloseTo(180 + direction * 40)
    expect(runtime.acceptedReferences).toBe(5)
  })

  it.each(['return', 'spread', 'hdg', 'gps', 'reach', 'downwind', 'maneuver'])(
    'keeps accepted wind when a same-tack window is interrupted by %s',
    reason => {
      const { runtime, origin, feed } = fixture()
      feed(1000, 36000, 135)
      for (let t = 37000; t <= 71000; t += 1000) {
        let hdg: number | null = 143
        if (reason === 'spread' && t >= 62000) hdg = t % 2000 ? 140 : 146
        if (reason === 'return' && t === 50000) hdg = 135
        if (reason === 'hdg' && t === 50000) hdg = null
        if (reason === 'reach' && t === 50000) hdg = 100
        if (reason === 'downwind' && t === 50000) hdg = 10
        if (reason === 'maneuver' && t === 50000) hdg = 185
        runtime.step('race-a', 'local', origin, { degrees: hdg, timestamp: t }, 90, t,
          gps(reason === 'gps' && t === 50000 ? 43000 : t, hdg ?? 143))
      }
      expect(runtime.wvmg).toBe(180)
      expect(runtime.acceptedReferences).toBe(1)
    },
  )

  it('waits for a GPS fix at or after the accepting HDG sample before changing the scale and VMG', () => {
    const { runtime, origin, feed } = fixture()
    feed(1000, 36000, 135)
    for (let t = 37000; t <= 72000; t += 1000) {
      runtime.step('race-a', 'local', origin, { degrees: 142, timestamp: t }, 90, t, gps(t - 100, 145))
    }
    expect(runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 180 })
    expect(runtime.liveVmg('race-a', 'local', origin, gps(71900, 145), 72000)).toBeCloseTo(6 * Math.cos(35 * Math.PI / 180))
    runtime.step('race-a', 'local', origin, { degrees: 142, timestamp: 72000 }, 90, 72010, gps(72000, 145))
    expect(runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 187 })
    expect(runtime.liveVmg('race-a', 'local', origin, gps(72000, 145), 72010)).toBeCloseTo(6 * Math.cos(42 * Math.PI / 180))
  })

  it('keeps Wtactical steering behavior separate and uses GPS COG/SOG for VMG', () => {
    const f = fixture()
    f.feed(1000, 36000, 145)
    f.step(37000, 155)
    expect(f.runtime.liveVmg('race-a', 'local', f.origin, gps(37000, 190), 37000)).toBeCloseTo(6)
    let tactical = createWindInstrumentState()
    for (let t = 1000; t <= 37000; t += 1000) tactical = stepWindInstrument(tactical, {
      nowMs: t, timestamp: t, courseDegrees: t === 37000 ? 155 : 145, courseReliable: true,
      windHeadingDegrees: 180, windReferenceFrame: 'true-north', alphaDegrees: 90, startGunTimeMs: 1000,
    }).state
    expect(tactical.estimatedWindHeadingDegrees).toBeCloseTo(200)
    expect(f.runtime.wvmg).toBeCloseTo(190)
    expect(f.origin.windHeadingDegrees).toBe(180)
  })

  it('publishes a new marker reference only on acceptance, including after a tack', () => {
    const f = fixture()
    f.feed(1000, 35000, 145)
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 180 })
    f.step(36000, 145)
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 190 })
    f.step(37000, 315) // downwind
    f.feed(38000, 72000, 225) // tack acquisition has not completed
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 190 })
    f.feed(73000, 80000, 225)
    expect(f.runtime.acceptedReferences).toBe(2)
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 180 })
  })

  it.each([25900, 26000, 31000, 36000])('restarts a changed alpha epoch at %s, retaining accepted wind', change => {
    const f = fixture()
    f.feed(1000, change - 1000, 145)
    f.step(change, 145, 100)
    f.feed(change + 1000, change + 34000, 145, 100)
    expect(f.runtime.acceptedReferences).toBe(0)
    f.step(change + 35000, 145, 100)
    expect(f.runtime.wvmg).toBeCloseTo(195)
    f.step(change + 36000, 145, 90)
    expect(f.runtime.wvmg).toBeCloseTo(195)
  })

  it('no-op alpha writes do not reset and duplicate references are consumed once', () => {
    const f = fixture(); f.feed(1000, 36000, 145, 90)
    f.step(36000, 145, 90); f.step(37000, 145, 90)
    expect(f.runtime.acceptedReferences).toBe(1)
  })

  it('uses a circular sampling mean across north', () => {
    const f = fixture(45)
    for (let t = 1000; t <= 36000; t += 1000) f.step(t, t % 2000 ? 359 : 1)
    expect(Math.abs(f.runtime.wvmg! - 45)).toBeLessThan(0.1)
  })

  it('retains accepted wind through tack, rejection, downwind and temporary HDG loss', () => {
    const f = fixture()
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 180 })
    f.feed(1000, 36000, 145)
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 190 })
    f.step(37000, null); f.step(38000, 270)
    f.feed(39000, 43000, 235)
    for (let t = 44000; t <= 78000; t += 1000) f.step(t, t % 2000 ? 215 : 245)
    expect(f.runtime.wvmg).toBeCloseTo(190)
    expect(f.runtime.acceptedReferences).toBe(1)
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 190 })
    expect(f.runtime.liveVmg('race-a', 'local', f.origin, gps(78000, 190), 78000)).toBeCloseTo(6)
    f.feed(79000, 120000, 235)
    expect(f.runtime.wvmg).toBeCloseTo(190)
    expect(f.runtime.acceptedReferences).toBe(2)
  })

  it('rejects a stable mean outside the expected tack sector', () => {
    const f = fixture(); f.feed(1000, 6000, 135); f.feed(7000, 36000, 160)
    expect(f.runtime.acceptedReferences).toBe(0)
    expect(f.runtime.wvmg).toBe(180)
  })

  it('keeps GPS quality/freshness/speed gates and withholds delayed GPS older than the reference', () => {
    const f = fixture(); f.feed(1000, 36000, 145)
    for (const bad of [gps(35000), gps(30000), { ...gps(36000), courseReliable: false }, { ...gps(36000), vmgCourseReliable: false },
      { ...gps(36000), speedKnots: null }, { ...gps(36000), speedKnots: -1 },
      { ...gps(36000), courseDegrees: null }, gps(40000)]) {
      expect(f.runtime.liveVmg('race-a', 'local', f.origin, bad, 36000)).toBeNull()
    }
    expect(f.runtime.liveVmg('race-a', 'local', f.origin, gps(36000, 190), 36000)).toBeCloseTo(6)
  })

  it('binds D11 only once on approval, keeps the gun snapshot intact, rejects earlier GPS and later edits', () => {
    const f = fixture(); f.runtime.invalidate(); f.runtime.begin('race-a', 'local', 1000, noWind, 1000)
    f.feed(1000, 40000, 135)
    expect(f.runtime.w0).toBeNull() // rendering Course alone never binds
    expect(f.runtime.windReference('race-a', 'local')).toBeNull()
    for (const bad of [noWind, { ...f.origin, windMeasurement: { ...f.origin.windMeasurement!, quality: 'poor' as const } },
      { ...f.origin, windMeasurement: { ...f.origin.windMeasurement!, referenceFrame: 'magnetic-north' as const } }]) {
      f.runtime.approveCourse('race-a', 'local', bad, 41000)
      expect(f.runtime.w0).toBeNull()
    }
    f.runtime.approveCourse('race-a', 'local', f.origin, 42000)
    expect(f.runtime.w0).toBe(180)
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 180 })
    expect(noWind.windHeadingDegrees).toBeNull()
    expect(f.runtime.liveVmg('race-a', 'local', f.origin, gps(41999), 42000)).toBeNull()
    expect(f.runtime.liveVmg('race-a', 'local', f.origin, gps(42000), 42000)).toBe(6)
    f.runtime.approveCourse('race-a', 'local', course(200), 43000)
    expect(f.runtime.w0).toBe(180)
    expect(f.runtime.liveVmg('race-a', 'local', course(200), gps(43000), 43000)).toBeNull()
    expect(f.runtime.liveVmg('race-a', 'local', f.origin, gps(44000), 44000)).toBe(6)
  })

  it('preserves acquisition across tabs (no runtime event), discards it across background and counts no elapsed samples', () => {
    const f = fixture(); f.feed(1000, 25000, 145)
    f.runtime.interrupt(25000); f.runtime.interrupt(90000)
    f.feed(90000, 124000, 145)
    expect(f.runtime.acceptedReferences).toBe(0)
    f.step(125000, 145)
    expect(f.runtime.wvmg).toBeCloseTo(190)
    f.runtime.interrupt(126000)
    expect(f.runtime.wvmg).toBeCloseTo(190)
    expect(f.runtime.windReference('race-a', 'local')).toEqual({ w0: 180, wvmg: 190 })
  })

  it('does not inherit across owners, races, End, restart or Continue, and cannot bind a late origin after recovery', () => {
    const f = fixture(); f.feed(1000, 36000, 145)
    expect(f.runtime.windReference('race-b', 'local')).toBeNull()
    expect(f.runtime.windReference('race-a', 'other-owner')).toBeNull()
    expect(f.runtime.liveVmg('race-b', 'local', f.origin, gps(36000), 36000)).toBeNull()
    f.runtime.step('race-a', 'other-owner', f.origin, { degrees: 145, timestamp: 37000 }, 90, 37000)
    expect(f.runtime.wvmg).toBeNull()
    f.runtime.approveCourse('race-a', 'other-owner', f.origin, 38000)
    expect(f.runtime.w0).toBeNull()
    f.runtime.begin('race-b', 'other-owner', 40000, course(220), 40000)
    expect(f.runtime.wvmg).toBe(220)
    f.runtime.invalidate() // End / explicit Continue uses no unapproved checkpoint
    expect(f.runtime.windReference('race-b', 'other-owner')).toBeNull()
    expect(f.runtime.liveVmg('race-b', 'other-owner', course(220), gps(41000), 41000)).toBeNull()
    const restarted = new RaceVmgWind()
    restarted.approveCourse('race-b', 'other-owner', course(220), 42000)
    expect(restarted.wvmg).toBeNull()
  })

  it('discards pending samples after HDG quality loss and reacquires a full window', () => {
    const f = fixture(); f.feed(1000, 25000, 145)
    f.step(26000, null)
    f.feed(27000, 61000, 145)
    expect(f.runtime.acceptedReferences).toBe(0)
    f.step(62000, 145)
    expect(f.runtime.acceptedReferences).toBe(1)
  })

  it('does not advance on a duplicate gun callback or stale HDG', () => {
    const f = fixture(); f.feed(1000, 36000, 145)
    f.runtime.begin('race-a', 'local', 1000, f.origin, 37000)
    expect(f.runtime.wvmg).toBeCloseTo(190)
    f.runtime.step('race-a', 'local', f.origin, { degrees: 135, timestamp: 38000 }, 100, 40000)
    expect(f.runtime.wvmg).toBeCloseTo(190)
    expect(f.runtime.acceptedReferences).toBe(1)
  })

  it('keeps same-owner Setup restoration separate from actual account boundaries', () => {
    expect(raceVmgOwnerContext({ status: 'restoring' }, 'owner-a')).toBe('owner-a')
    expect(raceVmgOwnerContext({ status: 'signed_in', ownerId: 'owner-a' }, 'owner-a')).toBe('owner-a')
    expect(raceVmgOwnerContext({ status: 'signed_out' }, 'owner-a')).toBe('local')
    expect(raceVmgOwnerContext({ status: 'signed_in', ownerId: 'owner-b' }, 'owner-a')).toBe('owner-b')
    expect(raceVmgOwnerContext({ status: 'restoring' })).toBe('unavailable')
  })

  it('enables ordinary iOS and development builds while preserving the web production gate', () => {
    expect(localRaceVmgEnabled(false, 'ios')).toBe(true)
    expect(localRaceVmgEnabled(false, 'web')).toBe(false)
    expect(localRaceVmgEnabled(true, 'web')).toBe(true)
    expect(localRaceVmgEnabled(false, 'android')).toBe(false)
  })
})

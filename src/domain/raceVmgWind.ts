import { averageAnglesDegrees, normalizeDegrees, shortestAngleDeltaDegrees } from './angles'
import { calculateVelocityMadeGood } from './navigation'
import { isFreshReliableVmgGps, isUsableWindReference } from './windReference'
import {
  createWindInstrumentState, REFERENCE_ESTABLISHMENT_MS, REFERENCE_MINIMUM_SAMPLES, REFERENCE_SETTLING_MS,
  stepWindInstrument, TACK_CONFIRMATION_MS, TACK_SECTOR_TOLERANCE_DEGREES, type SailingTack,
} from './windShiftInstrument'
import { isFreshTacticalHeading, type TacticalHeading } from './tacticalHeading'
import type { CourseState, FilteredGpsReading } from '../types'

const MIN_SHIFT_DEGREES = 5
const MAX_SHIFT_SPREAD_DEGREES = 3
const MAX_EVIDENCE_GAP_MS = 2500
const MIN_SHIFT_SPEED_KNOTS = 1.5

interface SameTackWindow {
  startedAt: number
  lastTimestamp: number
  firstHeading: number
  samples: number[]
  result?: { mean: number; timestamp: number }
}

/** Transient state. No checkpoint/history or ownership inference on recovery. */
export class RaceVmgWind {
  private raceId: string | null = null
  private owner: string | null = null
  private gun: number | null = null
  private blocked = true
  private acquisition = createWindInstrumentState()
  private sameTack: SameTackWindow | null = null
  private eligibleAfter = 0
  private referenceTime = 0
  private lastProcessedTime = 0
  private origin: CourseState | null = null
  w0: number | null = null
  wvmg: number | null = null
  acceptedReferences = 0

  begin(raceId: string, owner: string, gun: number, course: CourseState, now: number) {
    if (this.matches(raceId, owner) && this.gun === gun) return
    this.clear()
    if (!Number.isFinite(gun) || !Number.isFinite(now) || gun > now) return
    this.raceId = raceId
    this.owner = owner
    this.gun = gun
    this.blocked = false
    this.eligibleAfter = now
    this.bindOrigin(course, gun)
  }

  clear() {
    this.raceId = this.owner = null
    this.gun = null
    this.blocked = true
    this.origin = null
    this.w0 = this.wvmg = null
    this.acceptedReferences = 0
    this.referenceTime = this.lastProcessedTime = this.eligibleAfter = 0
    this.acquisition = createWindInstrumentState()
    this.sameTack = null
  }

  /** Owner change and recovery fail closed for this race; only a new gun can begin again. */
  invalidate() { this.clear() }

  interrupt(now: number) {
    this.acquisition = createWindInstrumentState()
    this.sameTack = null
    this.eligibleAfter = Math.max(this.eligibleAfter, now)
  }

  private matches(raceId: string | null, owner: string) {
    return !this.blocked && this.raceId === raceId && this.owner === owner
  }

  windReference(raceId: string | null, owner: string): { w0: number; wvmg: number } | null {
    return this.matches(raceId, owner) && this.w0 !== null && this.wvmg !== null
      ? { w0: this.w0, wvmg: this.wvmg }
      : null
  }

  private bindOrigin(course: CourseState, time: number) {
    if (this.w0 !== null || !isUsableWindReference(course.windHeadingDegrees, course.windMeasurement)) return
    this.origin = { ...course, windMeasurement: { ...course.windMeasurement! } }
    this.w0 = this.wvmg = normalizeDegrees(course.windHeadingDegrees)
    this.referenceTime = time
  }

  /** Called only by the Course approval action, never by restored/current Course rendering. */
  approveCourse(raceId: string | null, owner: string, course: CourseState, now: number) {
    if (!this.matches(raceId, owner) || this.gun === null || !Number.isFinite(now) || now < this.gun || now < this.lastProcessedTime) return
    if (this.w0 === null) {
      this.bindOrigin(course, now)
      this.interrupt(now)
    }
  }

  private compatible(course: CourseState) {
    return this.origin !== null && isUsableWindReference(course.windHeadingDegrees, course.windMeasurement) &&
      isUsableWindReference(course.windHeadingDegrees, this.origin.windMeasurement)
  }

  step(raceId: string | null, owner: string, course: CourseState, heading: TacticalHeading, alpha: number, now: number, gps?: FilteredGpsReading) {
    if (!this.matches(raceId, owner)) { this.invalidate(); return }
    if (!Number.isFinite(now) || now < this.lastProcessedTime) { this.interrupt(this.lastProcessedTime); return }
    this.lastProcessedTime = now
    if (!this.compatible(course) || this.w0 === null) { this.interrupt(now); return }
    // Same stable-tack engine and acceptance gates as Wtactical, with an independent lifecycle.
    const previous = this.acquisition
    const next = stepWindInstrument(previous, {
      nowMs: now, timestamp: heading.timestamp, courseDegrees: heading.degrees,
      courseReliable: isFreshTacticalHeading(heading, now), windHeadingDegrees: this.w0,
      windReferenceFrame: 'true-north', alphaDegrees: alpha,
      startGunTimeMs: Math.max(this.gun!, this.eligibleAfter),
    }).state
    this.acquisition = next
    if (previous.phase === 'establishing' && previous.alphaDegrees === alpha && next.phase === 'steady' &&
        next.lockedCourseReferenceDegrees !== null && next.tack !== null && heading.timestamp !== null && heading.timestamp > this.referenceTime) {
      this.accept(next.lockedCourseReferenceDegrees, next.tack, alpha, heading.timestamp)
    }
    if (previous.phase === 'steady' && next.phase === 'steady' && next.tack !== null &&
        previous.tack === next.tack && next.alphaDegrees === alpha && previous.alphaDegrees === alpha &&
        next.lockedCourseReferenceDegrees !== null && this.wvmg !== null && isFreshTacticalHeading(heading, now) &&
        gps && isFreshReliableVmgGps(gps, now) && gps.timestamp! <= now && gps.speedKnots! >= MIN_SHIFT_SPEED_KNOTS) {
      this.stepSameTack(heading.degrees!, heading.timestamp!, next.lockedCourseReferenceDegrees, next.tack, alpha, gps)
    } else {
      this.sameTack = null
    }
  }

  private accept(mean: number, tack: SailingTack, alpha: number, timestamp: number) {
    this.wvmg = normalizeDegrees(mean + (tack === 'starboard' ? alpha / 2 : -alpha / 2))
    this.referenceTime = timestamp
    this.acceptedReferences += 1
  }

  private stepSameTack(heading: number, timestamp: number, reference: number, tack: SailingTack, alpha: number, gps: FilteredGpsReading) {
    const shift = shortestAngleDeltaDegrees(heading, reference)
    const course = gps.courseDegrees!
    const wind = this.wvmg!
    const windAngle = shortestAngleDeltaDegrees(course, wind)
    if (timestamp <= this.referenceTime || Math.abs(shift) < MIN_SHIFT_DEGREES || Math.abs(shift) > TACK_SECTOR_TOLERANCE_DEGREES ||
        Math.abs(shortestAngleDeltaDegrees(course, heading)) > TACK_SECTOR_TOLERANCE_DEGREES ||
        Math.abs(windAngle) > alpha / 2 + TACK_SECTOR_TOLERANCE_DEGREES || Math.sign(windAngle) !== (tack === 'starboard' ? -1 : 1)) {
      this.sameTack = null
      return
    }

    const window = this.sameTack
    if (!window || timestamp - window.lastTimestamp > MAX_EVIDENCE_GAP_MS) {
      this.sameTack = { startedAt: timestamp, lastTimestamp: timestamp, firstHeading: heading, samples: [] }
      return
    }
    if (timestamp < window.lastTimestamp ||
        Math.abs(shortestAngleDeltaDegrees(heading, window.firstHeading)) > MAX_SHIFT_SPREAD_DEGREES) {
      this.sameTack = null
      return
    }

    const elapsed = timestamp - window.startedAt
    if (!window.result && timestamp > window.lastTimestamp &&
        elapsed >= TACK_CONFIRMATION_MS + REFERENCE_SETTLING_MS) {
      window.samples.push(heading)
      if (elapsed >= TACK_CONFIRMATION_MS + REFERENCE_ESTABLISHMENT_MS) {
        const offsets = window.samples.map(sample => shortestAngleDeltaDegrees(sample, window.firstHeading))
        const mean = averageAnglesDegrees(window.samples)
        if (mean === null || offsets.length < REFERENCE_MINIMUM_SAMPLES ||
            Math.max(...offsets) - Math.min(...offsets) > MAX_SHIFT_SPREAD_DEGREES ||
            Math.abs(shortestAngleDeltaDegrees(mean, reference)) < MIN_SHIFT_DEGREES) {
          this.sameTack = null
          return
        }
        window.result = { mean, timestamp }
      }
    }
    window.lastTimestamp = timestamp
    // Publish the marker and VMG reference together once a compatible GPS fix can use it.
    if (!window.result || gps.timestamp! < window.result.timestamp) return

    const { mean, timestamp: effectiveAt } = window.result
    this.accept(mean, tack, alpha, effectiveAt)
    // Only the independent VMG tack tracker moves. The tactical dot reference stays fixed.
    this.acquisition = {
      ...this.acquisition,
      lockedCourseReferenceDegrees: mean,
      tackWindHeadingDegrees: this.wvmg,
      estimatedWindHeadingDegrees: this.wvmg,
    }
    this.sameTack = null
  }

  liveVmg(raceId: string | null, owner: string, course: CourseState, gps: FilteredGpsReading, now: number, displayedSpeed = gps.speedKnots): number | null {
    if (!this.matches(raceId, owner) || !this.compatible(course) || this.wvmg === null ||
        !isFreshReliableVmgGps(gps, now) || gps.timestamp! < this.referenceTime ||
        displayedSpeed === null || !Number.isFinite(displayedSpeed) || displayedSpeed < 0) return null
    return calculateVelocityMadeGood(displayedSpeed, gps.courseDegrees!, this.wvmg)
  }
}

// Owner-approved for ordinary iOS builds. Other production platforms retain their existing path.
export function localRaceVmgEnabled(development: boolean, platform: string): boolean { return development || platform === 'ios' }

/** A same-account validation on Setup remount is not an owner switch. */
export function raceVmgOwnerContext(snapshot: { status: string; ownerId?: string } | null | undefined, previous = 'unavailable'): string {
  if (snapshot?.ownerId) return snapshot.ownerId
  if (snapshot?.status === 'restoring') return previous
  return !snapshot || snapshot.status === 'signed_out' ? 'local' : 'unavailable'
}

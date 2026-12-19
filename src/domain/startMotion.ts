import { shortestAngleDeltaDegrees } from './angles'
import { GOOD_GPS_ACCURACY_METERS } from './gps'
import { GPS_SPEED_MAX_REASONABLE_KNOTS, isReliableGpsSpeedPosition } from './gpsSpeed'
import { calculateBearingDegrees } from './navigation'
import { KNOTS_TO_METERS_PER_SECOND, MIN_TTL_SPEED_KNOTS } from './startLine'
import { isFreshTacticalHeading, type TacticalHeading } from './tacticalHeading'
import type { LiveGpsReading } from '../types'

export const START_FIX_MAX_AGE_MS = 5000
export const START_FIX_APPROXIMATE_AGE_MS = 2000
const SHORT_WINDOW_MS = 3000
const METERS_PER_DEGREE = Math.PI * 6_371_000 / 180

type Fix = LiveGpsReading & { latitude: number; longitude: number; accuracyMeters: number; timestamp: number }
type Velocity = { speedKnots: number; courseDegrees: number; speedError: number; courseError: number }

export interface StartMotionEstimate {
  timestamp: number
  speedKnots: number | null
  courseDegrees: number | null
  speedError: number
  courseError: number
  approximate: boolean
}

function angleBetween(a: number, b: number) {
  return Math.abs(shortestAngleDeltaDegrees(a, b))
}

function distance(a: Fix, b: Fix) {
  const east = shortestAngleDeltaDegrees(b.longitude, a.longitude) * Math.cos(a.latitude * Math.PI / 180)
  return Math.hypot(east, b.latitude - a.latitude) * METERS_PER_DEGREE
}

function shortPositionEvidence(history: Fix[], current: Fix) {
  let weak: Velocity | null = null
  for (const previous of [...history].reverse()) {
    const elapsed = (current.timestamp - previous.timestamp) / 1000
    if (elapsed < 0.65) continue
    const traveled = distance(previous, current)
    const accuracy = Math.max(0.5, previous.accuracyMeters, current.accuracyMeters)
    const speedKnots = traveled / elapsed / KNOTS_TO_METERS_PER_SECOND
    if (traveled < Math.max(0.45, accuracy * 0.5) || speedKnots > GPS_SPEED_MAX_REASONABLE_KNOTS) continue
    const position: Velocity = {
      speedKnots, courseDegrees: calculateBearingDegrees(previous, current),
      speedError: accuracy / elapsed / KNOTS_TO_METERS_PER_SECOND,
      courseError: Math.atan2(accuracy, traveled) * 180 / Math.PI,
    }
    if (traveled >= 1.45 * accuracy && speedKnots - position.speedError > 0.35) return { position, strong: true }
    weak ??= position
  }
  return weak && { position: weak, strong: false }
}

function nativeVelocity(fix: Fix): Velocity | null {
  const { speedKnots, courseDegrees, speedAccuracyMetersPerSecond, courseAccuracyDegrees } = fix
  if (speedKnots === null || !Number.isFinite(speedKnots) || speedKnots < MIN_TTL_SPEED_KNOTS ||
      speedKnots > GPS_SPEED_MAX_REASONABLE_KNOTS || courseDegrees === null || !Number.isFinite(courseDegrees) ||
      courseDegrees < 0 || courseDegrees >= 360) return null
  const speedError = speedAccuracyMetersPerSecond === undefined ? speedKnots * 0.3 :
    (speedAccuracyMetersPerSecond ?? Infinity) / KNOTS_TO_METERS_PER_SECOND
  const courseError = courseAccuracyDegrees === undefined ? 25 : courseAccuracyDegrees ?? Infinity
  if (!(speedError >= 0 && speedError <= Math.min(speedKnots * 0.65, 1.3) && courseError >= 0 && courseError <= 35)) return null
  return { speedKnots, courseDegrees, speedError, courseError }
}

export class StartMotionEstimator {
  private history: Fix[] = []
  private lastFix: Fix | null = null
  private lastNative: Velocity | null = null
  private lastAccepted: Velocity | null = null
  private headingReference: TacticalHeading | null = null
  private headingCandidate: TacticalHeading | null = null
  private headingTimestamp: number | null = null
  private boundary = -Infinity
  private oldCourse: number | null = null

  private markBoundary(timestamp: number, oldCourse: number | null) {
    this.boundary = Math.max(this.boundary, timestamp)
    this.oldCourse = oldCourse
    this.history = []
    this.lastAccepted = null
  }

  observeHeading(heading: TacticalHeading, now: number): boolean {
    if (!isFreshTacticalHeading(heading, now) || heading.timestamp! <= (this.headingTimestamp ?? -Infinity)) return false
    const gap = heading.timestamp! - (this.headingTimestamp ?? -Infinity)
    this.headingTimestamp = heading.timestamp
    if (!this.headingReference || gap > 1000 || heading.timestamp! - this.headingReference.timestamp! > 2000) {
      this.headingReference = heading
      this.headingCandidate = null
      return false
    }
    if (angleBetween(heading.degrees!, this.headingReference.degrees!) < 18) {
      this.headingCandidate = null
      return false
    }
    const candidate = this.headingCandidate
    this.headingCandidate = heading
    if (!candidate || angleBetween(candidate.degrees!, heading.degrees!) > 30) return false
    this.headingReference = heading
    this.headingCandidate = null
    if (this.boundary >= candidate.timestamp! - 1000) return false
    this.markBoundary(candidate.timestamp!, this.oldCourse ?? this.lastAccepted?.courseDegrees ?? this.lastNative?.courseDegrees ?? null)
    return true
  }

  add(reading: LiveGpsReading): StartMotionEstimate | null {
    if (!isReliableGpsSpeedPosition(reading) || reading.accuracyMeters > GOOD_GPS_ACCURACY_METERS) {
      this.history = []
      this.lastFix = null
      this.lastNative = null
      this.lastAccepted = null
      return null
    }

    const { timestamp } = reading
    if (this.lastFix && timestamp <= this.lastFix.timestamp) return null
    const previous = this.lastFix && timestamp - this.lastFix.timestamp <= START_FIX_MAX_AGE_MS ? this.lastFix : null
    const interval = previous ? (timestamp - previous.timestamp) / 1000 : Infinity
    if (interval > START_FIX_MAX_AGE_MS / 1000) {
      this.history = []
      this.lastNative = null
      this.lastAccepted = null
      if (timestamp - this.boundary > START_FIX_MAX_AGE_MS) this.oldCourse = null
    }
    const traveled = previous ? distance(previous, reading) : Infinity
    if (previous && traveled > GPS_SPEED_MAX_REASONABLE_KNOTS * KNOTS_TO_METERS_PER_SECOND * interval +
      previous.accuracyMeters + reading.accuracyMeters) return null

    const native = nativeVelocity(reading)
    const previousNative = this.lastNative
    // A changed qualified COG also detects a maneuver when HDG is unavailable. The new fix may itself be usable.
    const gpsTurn = native && previousNative && angleBetween(native.courseDegrees, previousNative.courseDegrees) >= 30
    const turnDisagrees = gpsTurn && previous && interval <= 3 &&
      traveled >= 1.45 * Math.max(0.5, previous.accuracyMeters, reading.accuracyMeters) &&
      angleBetween(native.courseDegrees, calculateBearingDegrees(previous, reading)) > 60
    if (gpsTurn && timestamp >= this.boundary) {
      this.markBoundary(timestamp, previousNative.courseDegrees)
    }
    this.lastNative = native
    this.lastFix = reading

    const history = this.history.filter(fix => timestamp - fix.timestamp <= SHORT_WINDOW_MS)
    const evidence = shortPositionEvidence(history, reading)
    // Bound the short buffer independently of driver cadence.
    this.history = [...history.slice(-15), reading]
    const nativeSpeed = reading.speedKnots !== null && Number.isFinite(reading.speedKnots) &&
      reading.speedKnots >= 0 && reading.speedKnots <= GPS_SPEED_MAX_REASONABLE_KNOTS ? reading.speedKnots : null
    const empty = { timestamp, speedKnots: nativeSpeed, courseDegrees: null, speedError: 0, courseError: 0, approximate: false }
    if (timestamp < this.boundary || (previous && interval >= 0.5 && traveled < 0.15)) return { ...empty, speedKnots: null }

    const speedAccuracy = reading.speedAccuracyMetersPerSecond
    if (nativeSpeed !== null && speedAccuracy != null && speedAccuracy >= 0 &&
        nativeSpeed + speedAccuracy / KNOTS_TO_METERS_PER_SECOND < MIN_TTL_SPEED_KNOTS) return empty

    const position = evidence?.position
    const agrees = native && position && angleBetween(native.courseDegrees, position.courseDegrees) <= 35 &&
      Math.abs(native.speedKnots - position.speedKnots) <= Math.max(0.7, position.speedError + native.speedError)
    const knownQuality = reading.speedAccuracyMetersPerSecond != null && reading.courseAccuracyDegrees != null
    const preTurnCourse = native && this.oldCourse !== null && angleBetween(this.oldCourse, native.courseDegrees) < 18
    const speedJump = native && previousNative && Math.abs(native.speedKnots - previousNative.speedKnots) > Math.max(2.5, 3 * interval)
    const usableNative = native && !turnDisagrees && (!speedJump || agrees) && (!preTurnCourse || (evidence?.strong && agrees)) &&
      (knownQuality || agrees) && (!evidence?.strong || agrees)
    const selected = usableNative ? native : evidence?.strong ? position : null
    if (!selected) return empty

    if (usableNative) this.oldCourse = null
    this.lastAccepted = selected
    return {
      timestamp, ...selected,
      approximate: !usableNative || !knownQuality || (timestamp - this.boundary <= SHORT_WINDOW_MS && !evidence?.strong) ||
        selected.speedError > Math.min(0.5, selected.speedKnots * 0.22) ||
        selected.courseError > 12,
    }
  }
}

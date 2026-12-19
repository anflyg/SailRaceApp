import { normalizeDegrees, shortestAngleDeltaDegrees } from './angles'
import { GPS_SPEED_MAX_REASONABLE_KNOTS, isReliableGpsSpeedPosition } from './gpsSpeed'
import { isFreshTacticalHeading, type TacticalHeading } from './tacticalHeading'
import type { LiveGpsReading } from '../types'

export const GPS_MOTION_MAX_AGE_MS = 5000
const KNOTS_PER_METER_PER_SECOND = 1.943844
const MAX_SPEED = GPS_SPEED_MAX_REASONABLE_KNOTS / KNOTS_PER_METER_PER_SECOND
const WINDOWS_SECONDS = [5, 8, 12, 16, 20, 24]
const METERS_PER_DEGREE = Math.PI * 6_371_000 / 180

type Fix = LiveGpsReading & { latitude: number; longitude: number; accuracyMeters: number; timestamp: number }
type Vector = { east: number; north: number }

export interface GpsMotionEstimate {
  timestamp: number
  speedKnots: number | null
  courseDegrees: number | null
  positionSpeedKnots: number | null
  positionCourseDegrees: number | null
  sampleCount: number
}

function localPosition(origin: Fix, fix: Fix): Vector {
  return {
    east: shortestAngleDeltaDegrees(fix.longitude, origin.longitude) * METERS_PER_DEGREE * Math.cos(origin.latitude * Math.PI / 180),
    north: (fix.latitude - origin.latitude) * METERS_PER_DEGREE,
  }
}

function speed(vector: Vector) { return Math.hypot(vector.east, vector.north) }
function course(vector: Vector) { return normalizeDegrees(Math.atan2(vector.east, vector.north) * 180 / Math.PI) }
function difference(a: Vector, b: Vector): Vector { return { east: a.east - b.east, north: a.north - b.north } }

function fitVelocity(fixes: Fix[]) {
  if (fixes.length < 3) return null
  const first = fixes[0]
  const points = fixes.map(fix => ({ ...localPosition(first, fix), t: (fix.timestamp - first.timestamp) / 1000 }))
  const span = points.at(-1)!.t
  if (span < 3) return null
  const mean = (read: (point: typeof points[number]) => number) => points.reduce((sum, point) => sum + read(point), 0) / points.length
  const t = mean(point => point.t)
  const east = mean(point => point.east)
  const north = mean(point => point.north)
  const variance = mean(point => (point.t - t) ** 2)
  const velocity = {
    east: mean(point => (point.t - t) * (point.east - east)) / variance,
    north: mean(point => (point.t - t) * (point.north - north)) / variance,
  }
  const residual = Math.sqrt(mean(point => (point.east - east - (point.t - t) * velocity.east) ** 2 +
    (point.north - north - (point.t - t) * velocity.north) ** 2))
  // Fix errors can be correlated. More fixes improve the fit but do not divide the reported error by sqrt(n).
  const accuracy = Math.max(1, ...fixes.map(fix => fix.accuracyMeters))
  return { velocity, uncertainty: Math.max(1.5 * accuracy, 3 * residual) / span, span, residual }
}

function positionVelocity(history: Fix[], current: Fix) {
  const recent = history.filter(fix => current.timestamp - fix.timestamp <= 6000)
  const recentFit = fitVelocity(recent)
  for (const window of WINDOWS_SECONDS) {
    const fit = fitVelocity(history.filter(fix => current.timestamp - fix.timestamp <= window * 1000))
    if (!fit) continue
    const velocity = fit.velocity
    const metersPerSecond = speed(velocity)
    if (metersPerSecond > MAX_SPEED || metersPerSecond * fit.span < 5 ||
        metersPerSecond - fit.uncertainty < 0.25 || fit.uncertainty > metersPerSecond * 0.48) continue
    // A long baseline cannot carry a pre-maneuver vector through a well-supported recent change.
    if (recentFit && speed(difference(velocity, recentFit.velocity)) > Math.max(0.35, recentFit.uncertainty, fit.uncertainty)) continue
    return fit
  }
  return null
}

export class GpsMotionEstimator {
  private history: Fix[] = []
  private latestTimestamp: number | null = null
  private headingAnchor: TacticalHeading | null = null
  private lastHeadingTimestamp: number | null = null

  add(reading: LiveGpsReading, heading: TacticalHeading, now: number): GpsMotionEstimate | null {
    const timestamp = reading.timestamp
    if (timestamp === null || !Number.isFinite(timestamp) || timestamp > now + 1000 ||
        (this.latestTimestamp !== null && timestamp <= this.latestTimestamp)) return null
    const estimate: GpsMotionEstimate = { timestamp, speedKnots: null, courseDegrees: null,
      positionSpeedKnots: null, positionCourseDegrees: null, sampleCount: 0 }
    if (now - timestamp > GPS_MOTION_MAX_AGE_MS) return null
    if (this.latestTimestamp !== null && timestamp - this.latestTimestamp > GPS_MOTION_MAX_AGE_MS) {
      this.history = []
      this.headingAnchor = null
    }
    this.latestTimestamp = timestamp
    if (!isReliableGpsSpeedPosition(reading)) {
      this.history = []
      return estimate
    }
    if (isFreshTacticalHeading(heading, now) && heading.timestamp! <= timestamp + 250 &&
        (this.lastHeadingTimestamp === null || heading.timestamp! > this.lastHeadingTimestamp)) {
      if (this.lastHeadingTimestamp === null || heading.timestamp! - this.lastHeadingTimestamp > GPS_MOTION_MAX_AGE_MS) this.headingAnchor = null
      this.lastHeadingTimestamp = heading.timestamp
      if (!this.headingAnchor) this.headingAnchor = heading
      else if (Math.abs(shortestAngleDeltaDegrees(heading.degrees!, this.headingAnchor.degrees!)) >= 20) {
        this.history = []
        this.headingAnchor = heading
      }
    }

    const previous = this.history.at(-1)
    if (previous && speed(localPosition(previous, reading)) >
        MAX_SPEED * (timestamp - previous.timestamp) / 1000 + previous.accuracyMeters + reading.accuracyMeters) return estimate
    this.history = this.history.filter(fix => timestamp - fix.timestamp <= WINDOWS_SECONDS.at(-1)! * 1000)
    // Avoid overweighting very short bursts. Every fix is still ingested and can update the estimate.
    const penultimate = this.history.at(-2)
    if (penultimate && timestamp - penultimate.timestamp < 200) this.history.pop()
    this.history.push(reading)
    estimate.sampleCount = this.history.length

    const lastMoving = this.history.findLast(fix => speed(localPosition(reading, fix)) > 0.15)
    const stillSince = lastMoving?.timestamp ?? this.history[0].timestamp
    if (timestamp - stillSince >= 3000) return { ...estimate, speedKnots: 0, positionSpeedKnots: 0 }
    if (previous && timestamp - previous.timestamp >= 500 && speed(localPosition(reading, previous)) <= 0.15) return estimate
    const nativeSpeed = reading.speedKnots !== null && Number.isFinite(reading.speedKnots) &&
      reading.speedKnots >= 0 && reading.speedKnots <= GPS_SPEED_MAX_REASONABLE_KNOTS ? reading.speedKnots : null
    const speedAccuracy = reading.speedAccuracyMetersPerSecond
    const courseAccuracy = reading.courseAccuracyDegrees
    const nativeSpeedQualified = speedAccuracy != null && speedAccuracy >= 0 && speedAccuracy <= 0.35
    const position = positionVelocity(this.history, reading)
    if (!position) {
      // Explicitly poor native speed is unavailable. Sources with no native accuracy can show SOG alone.
      if (speedAccuracy === undefined || nativeSpeedQualified) {
        const lastNativeSpeeds = this.history.slice(-3, -1).map(fix => fix.speedKnots)
        const spike = nativeSpeed !== null && lastNativeSpeeds.length === 2 &&
          lastNativeSpeeds.every(value => value !== null && Math.abs(nativeSpeed - value) > 1.5)
        if (!spike) estimate.speedKnots = nativeSpeed
      }
      return estimate
    }
    const positionSpeed = speed(position.velocity)
    const positionCourse = course(position.velocity)
    estimate.positionSpeedKnots = positionSpeed * KNOTS_PER_METER_PER_SECOND
    estimate.positionCourseDegrees = positionCourse
    const nativeCourse = reading.courseDegrees
    const nativeSpeedAgrees = nativeSpeed !== null && nativeSpeedQualified &&
      Math.abs(nativeSpeed / KNOTS_PER_METER_PER_SECOND - positionSpeed) <= Math.min(0.35, position.uncertainty + speedAccuracy)
    const nativeCourseAgrees = nativeSpeedAgrees && nativeCourse !== null && Number.isFinite(nativeCourse) &&
      courseAccuracy != null && courseAccuracy >= 0 && courseAccuracy <= 20 &&
      Math.abs(shortestAngleDeltaDegrees(nativeCourse, positionCourse)) <= 15
    estimate.speedKnots = nativeSpeedAgrees ? nativeSpeed : estimate.positionSpeedKnots
    // A straight, low-residual track already has a stable course. Let qualified native COG
    // contribute more when the fit has lateral scatter, within the source-agreement bound.
    const nativeWeight = Math.min(0.7, position.residual / Math.max(1, reading.accuracyMeters))
    estimate.courseDegrees = nativeCourseAgrees
      ? normalizeDegrees(positionCourse + nativeWeight * shortestAngleDeltaDegrees(nativeCourse, positionCourse))
      : positionCourse
    return estimate
  }
}

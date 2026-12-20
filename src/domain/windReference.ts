import { shortestAngleDeltaDegrees } from './angles'
import { COURSE_SAMPLE_MAX_AGE_MS } from './windShiftInstrument'
import type { FilteredGpsReading } from '../types'
import { MIN_WIND_HEADING_SAMPLES, type WindHeadingMeasurementResult } from '../services/sensors/windHeadingService'

function validAngle(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 360
}

export function isUsableWindReference(
  heading: number | null | undefined,
  measurement: WindHeadingMeasurementResult | null | undefined,
  _raceId?: string,
): heading is number {
  return validAngle(heading) && measurement?.referenceFrame === 'true-north' && measurement.quality === 'good' &&
    (measurement.selectedHeadingSource === 'back-vector-row' || measurement.selectedHeadingSource === 'back-vector-column') &&
    Number.isInteger(measurement.sampleCount) && measurement.sampleCount >= MIN_WIND_HEADING_SAMPLES &&
    measurement.qualityModel === 'core-motion-v1' &&
    typeof measurement.spreadDegrees === 'number' && Number.isFinite(measurement.spreadDegrees) &&
    measurement.spreadDegrees >= 0 && measurement.spreadDegrees <= 10 &&
    validAngle(measurement.headingDegrees) && validAngle(measurement.selectedHeadingDegrees) &&
    Math.abs(shortestAngleDeltaDegrees(heading, measurement.headingDegrees)) < 1e-6 &&
    Math.abs(shortestAngleDeltaDegrees(measurement.headingDegrees, measurement.selectedHeadingDegrees)) < 1e-6
}

export type WindReferenceRejectionReason = 'missing' | 'north-reference' | 'quality' | 'remeasure' | 'metadata'

export function assessWindReference(
  heading: number | null | undefined,
  measurement: WindHeadingMeasurementResult | null | undefined,
): { usable: boolean; rejectionReason: WindReferenceRejectionReason | null } {
  const usable = isUsableWindReference(heading, measurement)
  if (usable) return { usable: true, rejectionReason: null }
  if (!validAngle(heading) || !measurement) return { usable: false, rejectionReason: 'missing' }
  if (measurement.referenceFrame !== 'true-north') return { usable: false, rejectionReason: 'north-reference' }
  if (measurement.quality !== 'good') return { usable: false, rejectionReason: 'quality' }
  if (measurement.qualityModel !== 'core-motion-v1') return { usable: false, rejectionReason: 'remeasure' }
  return { usable: false, rejectionReason: 'metadata' }
}

export function isFreshReliableGps(
  gps: FilteredGpsReading,
  course: number | null,
  timestamp: number | null,
  nowMs = Date.now(),
): boolean {
  return gps.courseReliable && validAngle(course) && typeof gps.speedKnots === 'number' &&
    Number.isFinite(gps.speedKnots) && gps.speedKnots >= 0 &&
    typeof timestamp === 'number' && Number.isFinite(timestamp) && Number.isFinite(nowMs) &&
    timestamp <= nowMs + 1_000 && nowMs - timestamp <= COURSE_SAMPLE_MAX_AGE_MS
}

export function isFreshReliableVmgGps(gps: FilteredGpsReading, nowMs = Date.now()): boolean {
  return gps.vmgCourseReliable === true && gps.presentationTimestamp === gps.timestamp &&
    isFreshReliableGps(gps, gps.courseDegrees, gps.presentationTimestamp, nowMs)
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { GPS_MOTION_MAX_AGE_MS, GpsMotionEstimator, type GpsMotionEstimate } from '../domain/gpsMotion'
import { NO_TACTICAL_HEADING, type TacticalHeading } from '../domain/tacticalHeading'
import type { FilteredGpsReading, LiveGpsReading } from '../types'

export function useGpsPresentation(gps: LiveGpsReading, motion: GpsMotionEstimate | null, simulationTime?: number): FilteredGpsReading {
  const [expiredTimestamp, setExpiredTimestamp] = useState<number | null>(null)
  const timestamp = motion?.timestamp
  useEffect(() => {
    if (timestamp === undefined || simulationTime !== undefined) return
    const expiresIn = timestamp + GPS_MOTION_MAX_AGE_MS + 1 - Date.now()
    if (expiresIn <= 0) return
    const timer = window.setTimeout(() => setExpiredTimestamp(timestamp), expiresIn)
    return () => window.clearTimeout(timer)
  }, [timestamp, simulationTime])

  return useMemo(() => {
    const accepted = motion && timestamp !== expiredTimestamp && motion.timestamp === gps.timestamp && (simulationTime ?? Date.now()) - motion.timestamp <= GPS_MOTION_MAX_AGE_MS &&
      (gps.status === 'watching' || gps.status === 'requesting') ? motion : null
    const speedKnots = accepted?.speedKnots ?? null
    const courseDegrees = accepted?.courseDegrees ?? null
    return {
      ...gps,
      speedKnots,
      courseDegrees,
      nativeSpeedKnots: gps.speedKnots,
      nativeCourseDegrees: gps.courseDegrees,
      positionSpeedKnots: accepted?.positionSpeedKnots ?? null,
      positionCourseDegrees: accepted?.positionCourseDegrees ?? null,
      fusedSpeedKnots: speedKnots,
      fusedCourseDegrees: courseDegrees,
      displayCourseDegrees: courseDegrees,
      courseReliable: courseDegrees !== null && speedKnots !== null,
      vmgCourseReliable: courseDegrees !== null && speedKnots !== null,
      presentationTimestamp: timestamp ?? null,
      sampleCount: accepted?.sampleCount ?? 0,
    }
  }, [gps, motion, timestamp, expiredTimestamp, simulationTime])
}

/** Accepts an already sampled reading for deterministic browser fixtures. */
export function useFilteredGps(gps: LiveGpsReading, heading: TacticalHeading = NO_TACTICAL_HEADING): FilteredGpsReading {
  const [motion, setMotion] = useState<GpsMotionEstimate | null>(null)
  const estimator = useRef(new GpsMotionEstimator())
  useEffect(() => {
    const next = estimator.current.add(gps, heading, Date.now())
    if (next) setMotion(next)
  }, [gps, heading])
  return useGpsPresentation(gps, motion)
}

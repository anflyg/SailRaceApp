import { useEffect, useMemo, useRef, useState } from 'react'
import { GPS_MOTION_MAX_AGE_MS, GpsMotionEstimator, type GpsMotionEstimate } from '../domain/gpsMotion'
import { GPS_SPEED_LAST_KNOWN_GRACE_MS } from '../domain/gpsSpeed'
import { NO_TACTICAL_HEADING, type TacticalHeading } from '../domain/tacticalHeading'
import type { FilteredGpsReading, LiveGpsReading } from '../types'

export function useGpsPresentation(gps: LiveGpsReading, motion: GpsMotionEstimate | null, simulationTime?: number): FilteredGpsReading {
  const [freshnessTick, setFreshnessTick] = useState(0)
  const timestamp = motion?.timestamp
  const speedTimestamp = motion?.scalarSpeed?.observedAt
  useEffect(() => {
    if (simulationTime !== undefined) return
    const now = Date.now()
    const expiries = [
      timestamp === undefined ? now : timestamp + GPS_MOTION_MAX_AGE_MS + 1,
      speedTimestamp === undefined ? now : speedTimestamp + GPS_SPEED_LAST_KNOWN_GRACE_MS + 1,
    ]
    const timers = expiries.filter(expiry => expiry > now).map(expiry =>
      window.setTimeout(() => setFreshnessTick(value => value + 1), expiry - now))
    return () => timers.forEach(timer => window.clearTimeout(timer))
  }, [timestamp, speedTimestamp, simulationTime])

  return useMemo(() => {
    const now = simulationTime ?? Date.now()
    const accepted = motion && motion.timestamp === gps.timestamp && now - motion.timestamp <= GPS_MOTION_MAX_AGE_MS &&
      (gps.status === 'watching' || gps.status === 'requesting') ? motion : null
    const speed = motion?.scalarSpeed
    const speedKnots = speed && now - speed.observedAt <= GPS_SPEED_LAST_KNOWN_GRACE_MS ? speed.speedKnots : null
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
      courseReliable: courseDegrees !== null,
      vmgCourseReliable: courseDegrees !== null && speedKnots !== null && speedKnots > 0 &&
        speedTimestamp === timestamp,
      presentationTimestamp: timestamp ?? null,
      sampleCount: accepted?.sampleCount ?? 0,
    }
  }, [gps, motion, timestamp, speedTimestamp, freshnessTick, simulationTime])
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

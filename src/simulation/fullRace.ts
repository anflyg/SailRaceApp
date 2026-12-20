import { createSailingSimulator, type SailingSimulatorConfig } from './sailingSimulator'
import { localPositionToGeoPoint } from './localCoordinates'
import type { CourseState } from '../types'

// A deterministic track in local metres. The initial position is calibrated so
// the boat crosses the start line at the gun, after sixty one-second samples.
export const FULL_RACE_DURATION_SECONDS = 570
export const FULL_RACE_CONFIG: SailingSimulatorConfig = {
  origin: { latitude: 0, longitude: 0 },
  initialPosition: { xMeters: 0, yMeters: -174 },
  accuracyMeters: 1,
  courseProfile: [
    { elapsedTimeSeconds: 0, courseDegrees: 45 },
    { elapsedTimeSeconds: 150, courseDegrees: 45 },
    { elapsedTimeSeconds: 162, courseDegrees: 315 },
    { elapsedTimeSeconds: 230, courseDegrees: 315 },
    { elapsedTimeSeconds: 242, courseDegrees: 45 },
    { elapsedTimeSeconds: 310, courseDegrees: 45 },
    { elapsedTimeSeconds: 330, courseDegrees: 135 },
    { elapsedTimeSeconds: 400, courseDegrees: 135 },
    { elapsedTimeSeconds: 415, courseDegrees: 225 },
    { elapsedTimeSeconds: 485, courseDegrees: 225 },
    { elapsedTimeSeconds: 505, courseDegrees: 315 },
    { elapsedTimeSeconds: 570, courseDegrees: 315 },
  ],
  speedProfile: [
    { elapsedTimeSeconds: 0, speedKnots: 4.5 },
    { elapsedTimeSeconds: 30, speedKnots: 6 },
    { elapsedTimeSeconds: 60, speedKnots: 6.5 },
    { elapsedTimeSeconds: 145, speedKnots: 6.3 },
    { elapsedTimeSeconds: 156, speedKnots: 4.4 },
    { elapsedTimeSeconds: 170, speedKnots: 6.2 },
    { elapsedTimeSeconds: 230, speedKnots: 6.2 },
    { elapsedTimeSeconds: 236, speedKnots: 4.5 },
    { elapsedTimeSeconds: 250, speedKnots: 6.1 },
    { elapsedTimeSeconds: 320, speedKnots: 4.8 },
    { elapsedTimeSeconds: 345, speedKnots: 7 },
    { elapsedTimeSeconds: 407, speedKnots: 5.4 },
    { elapsedTimeSeconds: 425, speedKnots: 7 },
    { elapsedTimeSeconds: 495, speedKnots: 4.8 },
    { elapsedTimeSeconds: 515, speedKnots: 6 },
    { elapsedTimeSeconds: 570, speedKnots: 5.5 },
  ],
}

export function fullRaceCourse(): CourseState {
  const sim = createSailingSimulator(FULL_RACE_CONFIG)
  const positions = new Map<number, { xMeters: number; yMeters: number }>()
  for (let second = 1; second <= 500; second++) {
    const sample = sim.step()
    if ([60, 320, 495].includes(second)) positions.set(second, { xMeters: sample.localXmeters, yMeters: sample.localYmeters })
  }
  const point = (xMeters: number, yMeters: number) => ({ ...localPositionToGeoPoint(FULL_RACE_CONFIG.origin, { xMeters, yMeters }), quality: 'good' as const })
  const start = positions.get(60)!
  const windward = positions.get(320)!
  const leeward = positions.get(495)!
  return { points: { startA: point(start.xMeters - 100, start.yMeters), startB: point(start.xMeters + 100, start.yMeters),
    kryss1: point(windward.xMeters, windward.yMeters - 33), lans1: point(leeward.xMeters, leeward.yMeters + 33) },
    windHeadingDegrees: 0, windMeasurement: { headingDegrees: 0, selectedHeadingDegrees: 0,
      selectedHeadingSource: 'back-vector-row', qualityModel: 'core-motion-v1', sampleCount: 40,
      referenceFrame: 'true-north', quality: 'good', accuracyDegrees: 2, spreadDegrees: 1, nativeDebug: null } }
}

/** A finish gate perpendicular to the final leg, crossed at 570 seconds. */
export function fullRaceFinishLine() {
  const sim = createSailingSimulator(FULL_RACE_CONFIG)
  let sample = sim.currentSample()
  for (let second = 0; second < FULL_RACE_DURATION_SECONDS; second++) sample = sim.step()
  const halfWidth = 50 / Math.sqrt(2)
  return {
    a: localPositionToGeoPoint(FULL_RACE_CONFIG.origin, { xMeters: sample.localXmeters - halfWidth, yMeters: sample.localYmeters - halfWidth }),
    b: localPositionToGeoPoint(FULL_RACE_CONFIG.origin, { xMeters: sample.localXmeters + halfWidth, yMeters: sample.localYmeters + halfWidth }),
  }
}

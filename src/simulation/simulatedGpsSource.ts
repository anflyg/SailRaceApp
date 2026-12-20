import type { GpsPositionCallback, GpsSource, GpsSourceOptions } from '../services/gps/gpsSource'
import {
  sampleToGpsPosition,
  type SailingSimulationSample,
  type SailingSimulator,
} from './sailingSimulator'

export interface SimulatedGpsSource extends GpsSource {
  getCurrentPosition(options: GpsSourceOptions): Promise<ReturnType<typeof sampleToGpsPosition>>
  currentSample(): SailingSimulationSample
  advance(): SailingSimulationSample
  setCommandedCourseDegrees(courseDegrees: number): void
}

export function createSimulatedGpsSource(simulator: SailingSimulator, clock?: () => number): SimulatedGpsSource {
  const callbacks = new Map<string, GpsPositionCallback>()
  let nextWatchId = 1
  const position = (sample: SailingSimulationSample) => {
    const gps = sampleToGpsPosition(sample)
    return clock ? { ...gps, timestamp: clock() } : gps
  }

  return {
    isAvailable: () => true,
    now: clock ?? (() => simulator.currentSample().timestamp),
    requestPermission: async () => 'granted',
    getCurrentPosition: async (_options: GpsSourceOptions) => position(simulator.currentSample()),
    watchPosition: async (_options: GpsSourceOptions, callback: GpsPositionCallback) => {
      const watchId = `simulated-watch-${nextWatchId}`
      nextWatchId += 1
      callbacks.set(watchId, callback)
      return watchId
    },
    clearWatch: async (watchId: string) => {
      callbacks.delete(watchId)
    },
    currentSample: () => simulator.currentSample(),
    setCommandedCourseDegrees: (courseDegrees) => simulator.setCommandedCourseDegrees(courseDegrees),
    advance: () => {
      const sample = simulator.step()
      const currentPosition = position(sample)

      callbacks.forEach((callback) => callback(currentPosition))

      return sample
    },
  }
}

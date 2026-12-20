export interface GpsPosition {
  latitude: number | null
  longitude: number | null
  accuracyMeters: number | null
  speedMetersPerSecond: number | null
  courseDegrees: number | null
  headingDegrees: number | null
  timestamp: number | null
  speedAccuracyMetersPerSecond?: number | null
  courseAccuracyDegrees?: number | null
}

export interface GpsSourceOptions {
  enableHighAccuracy: boolean
  timeout: number
  maximumAge: number
  minimumUpdateInterval: number
  interval: number
}

export type GpsPositionCallback = (position: GpsPosition | null, error?: unknown) => void

export interface GpsSource {
  foregroundOnly?: boolean
  now?(): number
  onIngest?(result: 'processed' | 'duplicate' | 'outOfOrder' | 'invalid', timestamp: number | null): void
  isAvailable(): boolean
  requestPermission(): Promise<'granted' | 'denied'>
  getCurrentPosition?(options: GpsSourceOptions): Promise<GpsPosition>
  watchPosition(options: GpsSourceOptions, callback: GpsPositionCallback, signal?: AbortSignal): Promise<string>
  clearWatch(watchId: string): Promise<void>
}

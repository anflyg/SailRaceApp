import { describe, expect, it, vi } from 'vitest'
import { Capacitor } from '@capacitor/core'
import { createRaceExportFiles } from './raceExport'
import type { Race } from '../types'

describe('race export diagnostics', () => {
  it('exports speed diagnostics in JSON, CSV and GPX', () => {
    const race: Race = {
      id: 'race-1', dayId: '2026-08-16', name: 'Test', createdAt: '2026-08-16T12:00:00.000Z', windMeasurement: { qualityModel: 'core-motion-v1', headingDegrees: 59.4, selectedHeadingDegrees: 59.4, selectedHeadingSource: 'back-vector-row', sampleCount: 40, referenceFrame: 'true-north', accuracyDegrees: 2, spreadDegrees: 3, quality: 'good', nativeDebug: { clTrueHeadingDegrees: 60, clMagneticHeadingDegrees: 58, headings: { backVectorHeadingDegrees: 59, backVectorHeadingRowDegrees: 59.4, frontVectorHeadingDegrees: 239, topEdgeHeadingDegrees: 90, rightEdgeHeadingDegrees: 180 }, matrix: { m11: 1, m12: 0, m13: 0, m21: 0, m22: 1, m23: 0, m31: 0, m32: 0, m33: 1 } } }, samples: [{
        timestamp: '2026-08-16T12:00:00.000Z', latitude: 59.3, longitude: 18.0, speedKnots: 4.5, nativeSpeedKnots: 1.2, positionSpeedKnots: 4.5, fusedSpeedKnots: 4.49, nativeCourseDegrees: 310, positionCourseDegrees: 45, fusedCourseDegrees: 45, headingDegrees: 359,
      }], events: [],
    }
    const files = createRaceExportFiles(race)
    const json = JSON.parse(files.find((file) => file.fileName.endsWith('.json'))!.content)
    expect(json.exportVersion).toBe(2)
    expect(json.appVersion).toBe('0.1.0')
    expect(json.buildNumber).toBe(import.meta.env.VITE_BUILD_NUMBER)
    expect(json.samples[0]).toMatchObject({ speedKnots: 4.5, nativeSpeedKnots: 1.2, positionSpeedKnots: 4.5, fusedSpeedKnots: 4.49, headingDegrees: 359 })
    expect(json.windMeasurement).toMatchObject({ qualityModel: 'core-motion-v1', selectedHeadingSource: 'back-vector-row', nativeDebug: { clTrueHeadingDegrees: 60 } })
    const csv = files.find((file) => file.fileName.endsWith('.csv'))!.content
    expect(csv).toContain('speedKnots,nativeSpeedKnots,positionSpeedKnots,fusedSpeedKnots')
    expect(csv).toContain('4.5,1.2,4.5,4.49')
    const gpx = files.find((file) => file.fileName.endsWith('.gpx'))!.content
    expect(gpx).toContain('aster:speedKnots')
    expect(gpx).toContain('aster:nativeSpeedKnots')
    expect(gpx).toContain('aster:positionSpeedKnots')
    expect(gpx).toContain('aster:fusedSpeedKnots')
    expect(csv).toContain('nativeCourseDegrees,positionCourseDegrees,fusedCourseDegrees')
    expect(gpx).toContain('aster:fusedCourseDegrees')
    expect(gpx).toContain('<aster:headingDegrees>359</aster:headingDegrees>')
  })
})

it('preserves legacy CSV positions and exports consistent recording and gun clocks', () => {
  const race: Race = { id: 'legacy', dayId: '2026-01-01', name: 'Test',
    createdAt: '2026-01-01T12:00:00Z', startGunTime: '2026-01-01T12:01:00Z', events: [], samples: [
      { timestamp: '2026-01-01T12:00:59Z', latitude: 0, longitude: 0, headingDegrees: 359 },
      { timestamp: '2026-01-01T12:01:01Z', latitude: 0, longitude: 0, elapsedSeconds: 1 },
    ] }
  const csv = createRaceExportFiles(race)[1].content
  const [header, pre, post] = csv.trimEnd().split('\n').map(line => line.split(','))
  expect(header[1]).toBe('elapsedSeconds')
  expect(header[13]).toBe('headingDegrees')
  expect(header.slice(-2)).toEqual(['elapsedFromRecordingStartSeconds', 'elapsedFromGunSeconds'])
  expect([pre[1], post[1], pre[13], post[13]]).toEqual(['59', '1', '359', ''])
  expect([pre.slice(-2), post.slice(-2)]).toEqual([['59', '-1'], ['61', '1']])
})

it('uses installed native export provenance and distinguishes the recording-start version', () => {
  const native = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true)
  try {
    const race: Race = { id: 'race', dayId: '2026-01-01', name: 'Test', createdAt: '2026-01-01T12:00:00Z',
      recordingStartApp: { version: '1.0', build: '32' }, events: [], samples: [] }
    const json = JSON.parse(createRaceExportFiles(race, { version: '1.1', build: '43' })[0].content)
    expect(json).toMatchObject({ appVersion: '1.1', buildNumber: '43', recordingStartApp: { version: '1.0', build: '32' } })
    const fromLegacy = JSON.parse(createRaceExportFiles({ ...race, recordingStartApp: undefined })[0].content)
    expect(fromLegacy).toMatchObject({ appVersion: null, buildNumber: null })
    expect(fromLegacy).not.toHaveProperty('recordingStartApp')
  } finally { native.mockRestore() }
})

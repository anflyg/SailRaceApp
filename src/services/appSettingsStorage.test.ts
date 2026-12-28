import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clampLaylineAlphaDegrees,
  clampWindShiftDegreesPerDot,
  DEFAULT_WIND_SHIFT_DEGREES_PER_DOT,
  loadAppSettings,
  saveAppSettings,
} from './appSettingsStorage'

const STORAGE_KEY = 'aster-race:app-settings:v1'

class MockStorage implements Storage {
  public readonly length = 0
  private readonly values = new Map<string, string>()

  clear(): void {
    this.values.clear()
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('advisory start preference', () => {
  it('defaults off with no settings, legacy settings or an invalid preference', () => {
    const storage = new MockStorage()
    vi.stubGlobal('localStorage', storage)
    expect(loadAppSettings().advisoryStartEnabled).toBe(false)
    storage.setItem(STORAGE_KEY, '{"language":"en"}')
    expect(loadAppSettings().advisoryStartEnabled).toBe(false)
    storage.setItem(STORAGE_KEY, '{"advisoryStartEnabled":"true"}')
    expect(loadAppSettings().advisoryStartEnabled).toBe(false)
  })

  it('persists both activation and deactivation', () => {
    vi.stubGlobal('localStorage', new MockStorage())
    const { layline } = loadAppSettings()
    saveAppSettings({ layline, advisoryStartEnabled: true })
    expect(loadAppSettings().advisoryStartEnabled).toBe(true)
    saveAppSettings({ layline, advisoryStartEnabled: false })
    expect(loadAppSettings().advisoryStartEnabled).toBe(false)
  })
})

describe('appSettingsStorage layline alpha', () => {
  it('clamp:ar alpha till 70–110°', () => {
    expect(clampLaylineAlphaDegrees(69)).toBe(70)
    expect(clampLaylineAlphaDegrees(70)).toBe(70)
    expect(clampLaylineAlphaDegrees(90)).toBe(90)
    expect(clampLaylineAlphaDegrees(110)).toBe(110)
    expect(clampLaylineAlphaDegrees(111)).toBe(110)
  })

  it('normaliserar sparade värden inom tillåtna gränser', () => {
    const storage = new MockStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify({
      layline: {
        enabled: true,
        alphaDegrees: 999,
      },
      displayMode: 'standard',
    }))
    vi.stubGlobal('localStorage', storage)

    const loaded = loadAppSettings()

    expect(loaded.layline.enabled).toBe(true)
    expect(loaded.layline.alphaDegrees).toBe(110)
    expect(loaded.language).toBe('sv')
  })

  it('bevarar äldre layline-inställningar när displayMode finns kvar', () => {
    const storage = new MockStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify({
      layline: {
        enabled: false,
        alphaDegrees: 72,
      },
      displayMode: 'sun',
    }))
    vi.stubGlobal('localStorage', storage)

    expect(loadAppSettings().layline).toEqual({ enabled: false, alphaDegrees: 72 })
    expect(loadAppSettings().language).toBe('sv')
  })

  it('sparar och läser tillbaka layline-inställningar', () => {
    const storage = new MockStorage()
    vi.stubGlobal('localStorage', storage)

    saveAppSettings({
      layline: {
        enabled: false,
        alphaDegrees: 72,
      },
    })

    const loaded = loadAppSettings()
    expect(loaded.layline.enabled).toBe(false)
    expect(loaded.layline.alphaDegrees).toBe(72)
  })

  it('sparar och läser tillbaka valt språk', () => {
    const storage = new MockStorage()
    vi.stubGlobal('localStorage', storage)
    saveAppSettings({ layline: { enabled: true, alphaDegrees: 90 }, language: 'en' })
    expect(loadAppSettings().language).toBe('en')
  })

  it('sparar och läser tillbaka valt kompassläge mellan appstarter', () => {
    const storage = new MockStorage()
    vi.stubGlobal('localStorage', storage)
    saveAppSettings({
      layline: { enabled: true, alphaDegrees: 90 },
      language: 'sv',
      compassDisplayMode: 'wind-relative',
    })
    expect(loadAppSettings().compassDisplayMode).toBe('wind-relative')
  })
})

describe('wind shift degrees per dot setting', () => {
  it('defaults to 5 and clamps integer controls to 2–10', () => {
    expect(DEFAULT_WIND_SHIFT_DEGREES_PER_DOT).toBe(5)
    expect(clampWindShiftDegreesPerDot(1)).toBe(2)
    expect(clampWindShiftDegreesPerDot(2)).toBe(2)
    expect(clampWindShiftDegreesPerDot(10)).toBe(10)
    expect(clampWindShiftDegreesPerDot(11)).toBe(10)
  })

  it('adds the default to older settings without changing existing values', () => {
    const storage = new MockStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify({ layline: { enabled: false, alphaDegrees: 72 }, language: 'en', compassDisplayMode: 'wind-relative' }))
    vi.stubGlobal('localStorage', storage)
    expect(loadAppSettings()).toMatchObject({
      layline: { enabled: false, alphaDegrees: 72 }, language: 'en', compassDisplayMode: 'wind-relative', windShiftDegreesPerDot: 5,
    })
  })

  it('round-trips valid values and safely defaults invalid stored values', () => {
    const storage = new MockStorage()
    vi.stubGlobal('localStorage', storage)
    saveAppSettings({ layline: { enabled: true, alphaDegrees: 90 }, windShiftDegreesPerDot: 8 })
    expect(loadAppSettings().windShiftDegreesPerDot).toBe(8)
    storage.setItem(STORAGE_KEY, JSON.stringify({ layline: { enabled: false, alphaDegrees: 72 }, windShiftDegreesPerDot: '8' }))
    expect(loadAppSettings()).toMatchObject({ layline: { enabled: false, alphaDegrees: 72 }, windShiftDegreesPerDot: 5 })
    storage.setItem(STORAGE_KEY, JSON.stringify({ windShiftDegreesPerDot: 99 }))
    expect(loadAppSettings().windShiftDegreesPerDot).toBe(10)
  })

  it.each([2, 5, 10])('persists %i degrees per indicator', value => {
    vi.stubGlobal('localStorage', new MockStorage())
    saveAppSettings({ layline: { enabled: false, alphaDegrees: 90 }, windShiftDegreesPerDot: value })
    expect(loadAppSettings().windShiftDegreesPerDot).toBe(value)
  })
})

describe('local phone-to-bow setting compatibility', () => {
  it('defaults legacy settings to zero, saves distance and rejects corrupt values', () => {
    const storage = new MockStorage()
    vi.stubGlobal('localStorage', storage)
    storage.setItem(STORAGE_KEY, JSON.stringify({ language: 'en' }))
    expect(loadAppSettings().phoneToBowMeters).toBe(0)
    for (const distance of [0, .1, 4.2, 15]) {
      saveAppSettings({ layline: { enabled: false, alphaDegrees: 90 }, phoneToBowMeters: distance })
      expect(loadAppSettings().phoneToBowMeters).toBe(distance)
    }
    for (const distance of [-1, 15.1, '4', null]) {
      storage.setItem(STORAGE_KEY, JSON.stringify({ phoneToBowMeters: distance }))
      expect(loadAppSettings().phoneToBowMeters).toBe(0)
    }
  })
})

describe('spoken accessibility settings', () => {
  it('defaults off, persists independent intervals, and rejects invalid stored settings', () => {
    const storage = new MockStorage()
    vi.stubGlobal('localStorage', storage)
    expect(loadAppSettings().speech).toEqual({ speed: { enabled: false, interval: 15 }, vmg: { enabled: false, interval: 15 }, heading: { enabled: false, interval: 15 }, windShift: false, countdown: false })
    const settings = loadAppSettings()
    settings.speech = { speed: { enabled: true, interval: 30 }, vmg: { enabled: true, interval: 120 }, heading: { enabled: false, interval: 240 }, windShift: true, countdown: true }
    saveAppSettings(settings)
    expect(loadAppSettings().speech).toEqual(settings.speech)
    storage.setItem(STORAGE_KEY, JSON.stringify({ speech: { speed: { enabled: 'true', interval: 16 }, vmg: { enabled: true, interval: 60 }, countdown: 1 } }))
    expect(loadAppSettings().speech).toEqual({ speed: { enabled: false, interval: 15 }, vmg: { enabled: true, interval: 60 }, heading: { enabled: false, interval: 15 }, windShift: false, countdown: false })
  })
})

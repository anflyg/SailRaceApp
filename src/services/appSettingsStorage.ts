import {
  DEFAULT_LAYLINE_ALPHA_DEGREES,
  MAX_LAYLINE_ALPHA_DEGREES,
  MIN_LAYLINE_ALPHA_DEGREES,
  type LaylineSettings,
} from '../types'
import { isValidBowDistance } from '../domain/bowGeometry'
import type { AppLanguage } from '../i18n/translations'

const STORAGE_KEY = 'aster-race:app-settings:v1'
export const DEFAULT_WIND_SHIFT_DEGREES_PER_DOT = 5
export const MIN_WIND_SHIFT_DEGREES_PER_DOT = 2
export const MAX_WIND_SHIFT_DEGREES_PER_DOT = 10

export const DEFAULT_LAYLINE_SETTINGS: LaylineSettings = {
  enabled: true,
  alphaDegrees: DEFAULT_LAYLINE_ALPHA_DEGREES,
}

export const SPEECH_INTERVALS = [15, 30, 60, 120, 240] as const
export type SpeechInterval = typeof SPEECH_INTERVALS[number]
export type SpokenInstrument = 'speed' | 'vmg' | 'heading'
export interface SpeechSettings {
  speed: { enabled: boolean; interval: SpeechInterval }
  vmg: { enabled: boolean; interval: SpeechInterval }
  heading: { enabled: boolean; interval: SpeechInterval }
  windShift: boolean
  countdown: boolean
}
export function defaultSpeechSettings(): SpeechSettings {
  return { speed: { enabled: false, interval: 15 }, vmg: { enabled: false, interval: 15 }, heading: { enabled: false, interval: 15 }, windShift: false, countdown: false }
}
function normalizeSpeechSettings(value: unknown): SpeechSettings {
  const defaults = defaultSpeechSettings()
  if (!isRecord(value)) return defaults
  for (const key of ['speed', 'vmg', 'heading'] as const) {
    const item = isRecord(value[key]) ? value[key] : null
    const interval = item?.interval
    defaults[key] = { enabled: item?.enabled === true, interval: SPEECH_INTERVALS.find(option => option === interval) ?? 15 }
  }
  defaults.windShift = value.windShift === true
  defaults.countdown = value.countdown === true
  return defaults
}

export type CompassDisplayMode = 'normal' | 'wind-relative'

export interface AppSettingsState {
  phoneToBowMeters: number
  speech: SpeechSettings
  advisoryStartEnabled: boolean
  layline: LaylineSettings
  language: AppLanguage
  compassDisplayMode: CompassDisplayMode
  windShiftDegreesPerDot: number
}

function createDefaultSettingsState(): AppSettingsState {
  return {
    phoneToBowMeters: 0,
    speech: defaultSpeechSettings(),
    advisoryStartEnabled: false,
    layline: DEFAULT_LAYLINE_SETTINGS,
    language: 'sv',
    compassDisplayMode: 'normal',
    windShiftDegreesPerDot: DEFAULT_WIND_SHIFT_DEGREES_PER_DOT,
  }
}

export function clampLaylineAlphaDegrees(alphaDegrees: number): number {
  return Math.min(MAX_LAYLINE_ALPHA_DEGREES, Math.max(MIN_LAYLINE_ALPHA_DEGREES, Math.round(alphaDegrees)))
}

export function loadAppSettings(): AppSettingsState {
  const storage = getLocalStorage()

  if (!storage) {
    return createDefaultSettingsState()
  }

  const storedValue = storage.getItem(STORAGE_KEY)

  if (!storedValue) {
    return createDefaultSettingsState()
  }

  try {
    return normalizeSettingsState(JSON.parse(storedValue))
  } catch {
    return createDefaultSettingsState()
  }
}

export function clampWindShiftDegreesPerDot(degrees: number): number {
  return Math.min(MAX_WIND_SHIFT_DEGREES_PER_DOT, Math.max(MIN_WIND_SHIFT_DEGREES_PER_DOT, Math.round(degrees)))
}

export function saveAppSettings(state: Pick<AppSettingsState, 'layline'> & Partial<Pick<AppSettingsState, 'language' | 'compassDisplayMode' | 'windShiftDegreesPerDot' | 'phoneToBowMeters' | 'speech' | 'advisoryStartEnabled'>>): void {
  const storage = getLocalStorage()

  if (!storage) {
    return
  }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeSettingsState(state)))
  } catch {
    // Ignore storage failures to keep runtime behavior stable.
  }
}

function normalizeSettingsState(value: unknown): AppSettingsState {
  if (!isRecord(value)) {
    return createDefaultSettingsState()
  }

  const laylineValue = isRecord(value.layline) ? value.layline : null

  return {
    speech: normalizeSpeechSettings(value.speech),
    advisoryStartEnabled: value.advisoryStartEnabled === true,
    phoneToBowMeters: isValidBowDistance(value.phoneToBowMeters) ? value.phoneToBowMeters : 0,
    layline: {
      enabled: typeof laylineValue?.enabled === 'boolean'
        ? laylineValue.enabled
        : DEFAULT_LAYLINE_SETTINGS.enabled,
      alphaDegrees: isFiniteNumber(laylineValue?.alphaDegrees)
        ? clampLaylineAlphaDegrees(laylineValue.alphaDegrees)
        : DEFAULT_LAYLINE_SETTINGS.alphaDegrees,
    },
    language: value.language === 'en' ? 'en' : 'sv',
    compassDisplayMode: value.compassDisplayMode === 'wind-relative' ? 'wind-relative' : 'normal',
    windShiftDegreesPerDot: isFiniteNumber(value.windShiftDegreesPerDot)
      ? clampWindShiftDegreesPerDot(value.windShiftDegreesPerDot)
      : DEFAULT_WIND_SHIFT_DEGREES_PER_DOT,
  }
}

function getLocalStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

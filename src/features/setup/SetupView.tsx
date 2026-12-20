import { useEffect, useState } from 'react'
import { AccountPanel } from '../../components/AccountPanel'
import { formatSignedDegrees } from '../../domain/format'
import { getGpsStatusDisplay } from '../../domain/gps'
import { accuracyStats, gpsDiagnostics, nativeGpsStats } from '../../services/gps/developmentGpsSource'
import { formatInstalledAppVersion, getInstalledAppInfo } from '../../services/installedAppInfo'
import {
  clampLaylineAlphaDegrees,
  clampWindShiftDegreesPerDot,
  MAX_WIND_SHIFT_DEGREES_PER_DOT,
  MIN_WIND_SHIFT_DEGREES_PER_DOT,
  type CompassDisplayMode,
  type SpeechSettings,
  SPEECH_INTERVALS,
} from '../../services/appSettingsStorage'
import {
  MAX_LAYLINE_ALPHA_DEGREES,
  MIN_LAYLINE_ALPHA_DEGREES,
} from '../../types'
import { useTranslation } from '../../i18n/LanguageContext'
import type {
  DeviceAttitudeReading,
  LiveGpsReading,
  RollPitchValues,
} from '../../types'

interface SetupViewProps {
  speechSettings?: SpeechSettings
  onSpeechSettingsChange?: (settings: SpeechSettings) => void
  phoneToBowMeters?: number
  onPhoneToBowMetersChange?: (meters: number) => void
  gps: LiveGpsReading
  attitude: DeviceAttitudeReading
  rollPitch: RollPitchValues | null
  isCalibrated: boolean
  onCalibrate: () => void
  laylineAlphaDegrees: number
  onLaylineAlphaDegreesChange: (alphaDegrees: number) => void
  windShiftDegreesPerDot: number
  onWindShiftDegreesPerDotChange: (degrees: number) => void
  compassDisplayMode: CompassDisplayMode
  onCompassDisplayModeChange: (mode: CompassDisplayMode) => void
}

export function SetupView({
  speechSettings,
  onSpeechSettingsChange,
  phoneToBowMeters = 0,
  onPhoneToBowMetersChange,
  gps,
  attitude,
  rollPitch,
  isCalibrated,
  onCalibrate,
  laylineAlphaDegrees,
  onLaylineAlphaDegreesChange,
  windShiftDegreesPerDot,
  onWindShiftDegreesPerDotChange,
  compassDisplayMode,
  onCompassDisplayModeChange,
}: SetupViewProps) {
  const { language, setLanguage, t } = useTranslation()
  const [installedAppVersion, setInstalledAppVersion] = useState<string | null>(null)
  const [diagnostics, setDiagnostics] = useState('')
  useEffect(() => {
    if (!import.meta.env.DEV || import.meta.env.VITE_DEV_GPS_DIAGNOSTIC !== 'true') return
    let disposed = false
    let pending = false
    const average = (sum: number, count: number, digits: number) => count ? (sum / count).toFixed(digits) : '—'
    const update = async () => {
      if (pending || document.visibilityState !== 'visible') return
      pending = true
      try {
        const native = await nativeGpsStats()
        const stats = gpsDiagnostics.snapshot(performance.now())
        const rows = Object.entries(accuracyStats).map(([name, a]) =>
          `${name}: n=${a.count}, position ±${average(a.horizontalSum, a.horizontalCount, 1)} m, ` +
          `speed ±${average(a.speedAccuracySum, a.speedAccuracyCount, 2)} m/s, course ±${average(a.courseAccuracySum, a.courseAccuracyCount, 1)}°`)
        if (!disposed) setDiagnostics([
          `Native: ${native.samples} samples, ${native.callbacks} callbacks, ${native.batches} batches`,
          `Native samples/s: ${average(native.samples, native.elapsedSeconds, 2)} (active time)`,
          `Bridge: ${stats.received}, ${stats.receivedHz?.toFixed(2) ?? '—'}/s`,
          `Processed: ${stats.processed}, ${stats.processedHz?.toFixed(2) ?? '—'}/s`,
          `Duplicates: ${stats.duplicate}, out of order: ${stats.outOfOrder}, invalid/stale: ${stats.invalid}`,
          `Delayed >2 s: ${stats.delayed}, longest processed gap: ${(stats.longestGapMs / 1000).toFixed(1)} s`,
          `Native minus bridge: ${native.samples - stats.received}, unaccounted bridge receipts: ${stats.unaccounted}`,
          ...rows,
        ].join('\n'))
      } catch {
        if (!disposed) setDiagnostics('GPS diagnostic unavailable')
      } finally { pending = false }
    }
    void update()
    const timer = window.setInterval(() => { void update() }, 1000)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [])
  const gpsStatus = getGpsStatusDisplay(gps)
  const canCalibrate = attitude.rollDegrees !== null && attitude.pitchDegrees !== null
  const systemStatusIssues = [
    !gpsStatus.isGood ? t(gpsStatus.status === 'missing' ? 'status.gpsUnavailable' : 'status.gpsUnreliable') : null,
    !attitude.motionAvailable ? t('status.motionUnavailable') : null,
    !attitude.headingAvailable ? t('status.headingUnavailable') : null,
  ].filter((issue): issue is string => issue !== null)
  const systemStatusLabel = systemStatusIssues.length === 0
    ? t('status.allSensorsOk')
    : systemStatusIssues.join(' · ')

  useEffect(() => {
    let active = true
    void getInstalledAppInfo().then(info => {
      if (active) setInstalledAppVersion(formatInstalledAppVersion(info))
    })
    return () => { active = false }
  }, [])

  return (
    <section className="view-section setup-view">
      {diagnostics && <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '0.8rem' }} aria-label="GPS diagnostics">{diagnostics}</pre>}
      <h2 className="setup-section-heading">{t('setup.calibration')}</h2>
      <div className="setup-calibration-panel">
        <div className="setup-roll-pitch">
          <span>R {rollPitch ? formatSignedDegrees(rollPitch.rollDegrees) : '—'}</span>
          <button
            type="button"
            className="primary-button setup-calibrate-button"
            onClick={onCalibrate}
            disabled={!canCalibrate}
          >
            {t('setup.calibrate')}
          </button>
          <span>S {rollPitch ? formatSignedDegrees(rollPitch.pitchDegrees) : '—'}</span>
        </div>
        <p className={`setup-calibration-status ${isCalibrated ? 'calibrated' : ''}`}>
          {isCalibrated ? t('setup.calibrated') : t('setup.notCalibrated')}
        </p>
      </div>

      <div className="setup-bow-distance">
        <label className="bow-distance-setting">
          {t('setup.phoneToBow')}
          <input type="number" aria-describedby="bow-offset-guidance" min="0" max="15" step="0.1" value={phoneToBowMeters}
            onChange={event => {
              if (event.target.value !== '' && event.target.validity.valid) onPhoneToBowMetersChange?.(Number(event.target.value))
            }} />
        </label>
        <p className="course-status" id="bow-offset-guidance">{t('course.bowCapture')}</p>
      </div>
      <h2 className="setup-section-heading">{t('sailing.windShiftInstruments')}</h2>
      <div className="setup-layline-panel" aria-label={t('setup.alpha')}>
        <div className="setup-layline-alpha-row">
          <span>{t('setup.alpha')}</span>
          <div className="setup-layline-alpha-control">
            <button
              type="button"
              aria-label={t('setup.decreaseAlpha')}
              onClick={() => onLaylineAlphaDegreesChange(
                clampLaylineAlphaDegrees(laylineAlphaDegrees - 1),
              )}
              disabled={laylineAlphaDegrees <= MIN_LAYLINE_ALPHA_DEGREES}
            >
              −
            </button>
            <strong>{laylineAlphaDegrees}°</strong>
            <button
              type="button"
              aria-label={t('setup.increaseAlpha')}
              onClick={() => onLaylineAlphaDegreesChange(
                clampLaylineAlphaDegrees(laylineAlphaDegrees + 1),
              )}
              disabled={laylineAlphaDegrees >= MAX_LAYLINE_ALPHA_DEGREES}
            >
              +
            </button>
          </div>
        </div>
        <div className="setup-layline-alpha-row">
          <span>{t('setup.windShiftDegreesPerDot')}</span>
          <div className="setup-layline-alpha-control">
            <button
              type="button"
              aria-label={t('setup.decreaseWindShiftDegreesPerDot')}
              onClick={() => onWindShiftDegreesPerDotChange(clampWindShiftDegreesPerDot(windShiftDegreesPerDot - 1))}
              disabled={windShiftDegreesPerDot <= MIN_WIND_SHIFT_DEGREES_PER_DOT}
            >−</button>
            <strong>{windShiftDegreesPerDot}</strong>
            <button
              type="button"
              aria-label={t('setup.increaseWindShiftDegreesPerDot')}
              onClick={() => onWindShiftDegreesPerDotChange(clampWindShiftDegreesPerDot(windShiftDegreesPerDot + 1))}
              disabled={windShiftDegreesPerDot >= MAX_WIND_SHIFT_DEGREES_PER_DOT}
            >+</button>
          </div>
        </div>
      </div>

      <div className="setup-compass">
        <h2 className="setup-section-heading">{t('setup.compass')}</h2>
        <div className="analysis-segmented-control" role="group" aria-label={t('setup.compass')}>
          <button type="button" className={compassDisplayMode === 'normal' ? 'active' : ''} aria-pressed={compassDisplayMode === 'normal'} onClick={() => onCompassDisplayModeChange('normal')}>{t('setup.compassNormal')}</button>
          <button type="button" className={compassDisplayMode === 'wind-relative' ? 'active' : ''} aria-pressed={compassDisplayMode === 'wind-relative'} onClick={() => onCompassDisplayModeChange('wind-relative')}>{t('setup.compassWindRelative')}</button>
        </div>
      </div>

      {speechSettings && onSpeechSettingsChange && <section aria-labelledby="speech-settings-heading">
        <h2 className="setup-section-heading" id="speech-settings-heading">{t('speech.title')}</h2>
        {(['speed', 'vmg', 'heading'] as const).map(key => <div key={key}>
          <label><input type="checkbox" checked={speechSettings[key].enabled} onChange={event => onSpeechSettingsChange({ ...speechSettings, [key]: { ...speechSettings[key], enabled: event.target.checked } })} /> {t(`speech.${key}`)}</label>{' '}
          <label>{t('speech.interval')} <select aria-label={`${t(`speech.${key}`)} ${t('speech.interval')}`} value={speechSettings[key].interval} onChange={event => {
            const interval = SPEECH_INTERVALS.find(option => option === Number(event.target.value))
            if (interval) onSpeechSettingsChange({ ...speechSettings, [key]: { ...speechSettings[key], interval } })
          }}>{SPEECH_INTERVALS.map(option => <option key={option} value={option}>{option} {t('speech.seconds')}</option>)}</select></label>
        </div>)}
        {(['windShift', 'countdown'] as const).map(key => <div key={key}><label><input type="checkbox" checked={speechSettings[key]} onChange={event => onSpeechSettingsChange({ ...speechSettings, [key]: event.target.checked })} /> {t(`speech.${key}`)}</label></div>)}
      </section>}
      <div className="setup-language">
        <h2 className="setup-section-heading">{t('setup.language')}</h2>
        <div className="analysis-segmented-control" role="group" aria-label={t('setup.language')}>
          <button type="button" className={language === 'sv' ? 'active' : ''} aria-pressed={language === 'sv'} onClick={() => setLanguage('sv')}>{t('language.swedish')}</button>
          <button type="button" className={language === 'en' ? 'active' : ''} aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>{t('language.english')}</button>
        </div>
      </div>

      <div className="setup-system-status" aria-live="polite">
        <h2 className="setup-section-heading">{t('setup.status')}</h2>
        <div className="setup-system-status-panel">
          <strong className={systemStatusIssues.length === 0 ? 'ready' : ''}>
            {systemStatusLabel}
          </strong>
        </div>
      </div>
      <AccountPanel />
      <section className="setup-about" aria-labelledby="setup-about-heading">
        <h2 className="setup-section-heading" id="setup-about-heading">{t('setup.aboutTitle')}</h2>
        <p className="setup-about-version">
          {t('setup.aboutVersion')} {installedAppVersion ?? t('setup.aboutVersionUnavailable')}
        </p>
      </section>
    </section>
  )
}

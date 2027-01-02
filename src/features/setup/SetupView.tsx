import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccountPanel } from '../../components/AccountPanel'
import { ProValue } from '../../components/CommercialAccess'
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
  subscription?: ReactNode
  onUpgrade?: () => void
  advisoryStartEnabled: boolean
  onAdvisoryStartChange: (enabled: boolean) => void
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

export function stepBowDistance(value: number, direction: -1 | 1): number {
  return Math.min(15, Math.max(0, Number((value + direction * 0.1).toFixed(10))))
}

export function SetupView({
  subscription,
  onUpgrade,
  advisoryStartEnabled,
  onAdvisoryStartChange,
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
  const advisoryDialog = useRef<HTMLDialogElement>(null)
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
    !gpsStatus.isGood ? t(gpsStatus.status === 'missing' ? 'setup.gpsUnavailable' : 'setup.gpsUnreliable') : null,
    !attitude.motionAvailable ? t('setup.motionUnavailable') : null,
    !attitude.headingAvailable ? t('setup.headingUnavailable') : null,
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
      <section className="settings-card" aria-labelledby="boat-heading">
        <h2 className="settings-card-heading" id="boat-heading"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2v15M11 3 3 16h8M13 5l7 11h-7M2 19h20l-3 3H5z" /></svg> {t('setup.boatGroup')}</h2>
      <div className="setup-calibration-panel">
        <div className="settings-attitude-values">
          <div><span>{t('setup.roll')} (R)</span><strong>{onUpgrade ? <ProValue onClick={onUpgrade} /> : rollPitch ? formatSignedDegrees(rollPitch.rollDegrees) : '—'}</strong></div>
          <div><span>{t('setup.pitch')} (S)</span><strong>{onUpgrade ? <ProValue onClick={onUpgrade} /> : rollPitch ? formatSignedDegrees(rollPitch.pitchDegrees) : '—'}</strong></div>
        </div>
        <div className="settings-calibration-actions">
          <p className={`setup-calibration-status ${isCalibrated ? 'calibrated' : ''}`}>
            {isCalibrated ? t('setup.calibrated') : t('setup.notCalibrated')}
          </p>
          <button type="button" className="primary-button setup-calibrate-button" onClick={onCalibrate} disabled={!canCalibrate}>
            {t('setup.calibrate')}
          </button>
        </div>
      </div>

      <div className="setup-bow-distance">
        <div className="bow-distance-setting">
          <label htmlFor="phone-to-bow">{t('setup.phoneToBow')} <span className="bow-distance-range">{t('setup.bowRange')}</span></label>
          <div className="setup-layline-alpha-control bow-distance-control">
            <button type="button" aria-label={t('setup.decreaseBowDistance')} disabled={phoneToBowMeters <= 0}
              onClick={() => onPhoneToBowMetersChange?.(stepBowDistance(phoneToBowMeters, -1))}>−</button>
            <input id="phone-to-bow" type="number" min="0" max="15" step="0.1" value={phoneToBowMeters}
              onChange={event => {
                if (event.target.value !== '' && event.target.validity.valid) onPhoneToBowMetersChange?.(Number(event.target.value))
              }} />
            <button type="button" aria-label={t('setup.increaseBowDistance')} disabled={phoneToBowMeters >= 15}
              onClick={() => onPhoneToBowMetersChange?.(stepBowDistance(phoneToBowMeters, 1))}>+</button>
          </div>
        </div>
      </div>
      </section>
      <section className="settings-card" aria-labelledby="instruments-heading">
      <h2 className="settings-card-heading" id="instruments-heading"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M2 8h13c4 0 4-5 1-5-2 0-3 1-3 2M2 12h18c3 0 3 5 0 5-2 0-3-1-3-2M2 16h9" /></svg> {t('setup.instrumentsGroup')}</h2>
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

      <div className="settings-speech-row">
        <label className="settings-switch-label">
          <input role="switch" type="checkbox" checked={advisoryStartEnabled} onChange={event => {
            if (event.target.checked) advisoryDialog.current?.showModal()
            else onAdvisoryStartChange(false)
          }} />
          <span>{t('setup.advisoryStart')}</span>
        </label>
      </div>
      <dialog ref={advisoryDialog} className="start-advice-dialog" aria-labelledby="start-advice-title" aria-describedby="start-advice-description">
        <h2 id="start-advice-title">{t('setup.advisoryStartTitle')}</h2>
        <div id="start-advice-description">
          <p>{t('setup.advisoryStartFactors')}</p>
          <p>{t('setup.advisoryStartUncertainty')}</p>
          <p>{t('setup.advisoryStartJudgment')}</p>
        </div>
        <form method="dialog" className="end-race-dialog-actions">
          <button type="submit" autoFocus>{t('recording.cancel')}</button>
          <button type="submit" className="primary-button" onClick={() => onAdvisoryStartChange(true)}>{t('setup.advisoryStartActivate')}</button>
        </form>
      </dialog>
      </section>
      {speechSettings && onSpeechSettingsChange && <section className="settings-card settings-speech" aria-labelledby="speech-settings-heading">
        <h2 className="settings-card-heading" id="speech-settings-heading"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3zM16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14" /></svg> {t('setup.speechGroup')}</h2>
        {(['speed', 'vmg', 'heading'] as const).map(key => <div key={key} className="settings-speech-row">
          {onUpgrade && key !== 'speed' ? <div className="settings-switch-label"><span>{t(`speech.${key}`)}</span> <ProValue onClick={onUpgrade} /></div> : <>
          <label className="settings-switch-label"><input role="switch" type="checkbox" checked={speechSettings[key].enabled} onChange={event => onSpeechSettingsChange({ ...speechSettings, [key]: { ...speechSettings[key], enabled: event.target.checked } })} /> <span>{t(`speech.${key}`)}</span></label>
          {speechSettings[key].enabled && <label className="settings-interval">{t('speech.interval')} <select aria-label={`${t(`speech.${key}`)} ${t('speech.interval')}`} value={speechSettings[key].interval} onChange={event => {
            const interval = SPEECH_INTERVALS.find(option => option === Number(event.target.value))
            if (interval) onSpeechSettingsChange({ ...speechSettings, [key]: { ...speechSettings[key], interval } })
          }}>{SPEECH_INTERVALS.map(option => <option key={option} value={option}>{option} {t('speech.seconds')}</option>)}</select></label>}
          </>}
        </div>)}
        {(['windShift', 'countdown'] as const).map(key => <div key={key} className="settings-speech-row">{onUpgrade && key === 'windShift' ? <div className="settings-switch-label"><span>{t(`speech.${key}`)}</span> <ProValue onClick={onUpgrade} /></div> : <label className="settings-switch-label"><input role="switch" type="checkbox" checked={speechSettings[key]} onChange={event => onSpeechSettingsChange({ ...speechSettings, [key]: event.target.checked })} /> <span>{t(`speech.${key}`)}</span></label>}</div>)}
      </section>}
      <div className="setup-language settings-card">
        <h2 className="settings-card-heading"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 4-5 14 0 18M12 3c5 4 5 14 0 18M5 7h14M5 17h14"/></svg> {t('setup.language')}</h2>
        <div className="analysis-segmented-control" role="group" aria-label={t('setup.language')}>
          <button type="button" className={language === 'sv' ? 'active' : ''} aria-pressed={language === 'sv'} onClick={() => setLanguage('sv')}>{t('language.swedish')}</button>
          <button type="button" className={language === 'en' ? 'active' : ''} aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>{t('language.english')}</button>
        </div>
      </div>

      {systemStatusIssues.length > 0 && <section className="settings-card settings-gps-status" aria-labelledby="gps-status-heading">
        <h2 className="settings-card-heading" id="gps-status-heading"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6.3 6.3l2.1 2.1m7.2 7.2 2.1 2.1m0-11.4-2.1 2.1m-7.2 7.2-2.1 2.1"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5"/></svg> {t('setup.status')}</h2>
        <p className="settings-gps-status-value warning" role="status">
          <span className="settings-status-indicator" aria-hidden="true" />{systemStatusLabel}
        </p>
      </section>}
      <AccountPanel />
      <a
        className="settings-card settings-help-link"
        href={language === 'sv'
          ? 'https://www.tackwise.se/manuals/tackwise-race-user-manual-sv.pdf'
          : 'https://www.tackwise.se/manuals/tackwise-race-user-manual-en.pdf'}
      >
        <span className="settings-help-title"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M4 5.5c2.8-.9 5.5-.5 8 1.2 2.5-1.7 5.2-2.1 8-1.2v13c-2.8-.9-5.5-.5-8 1.2-2.5-1.7-5.2-2.1-8-1.2zM12 6.7v13"/></svg>{t('setup.userManual')}</span>
        <svg className="settings-external-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/></svg>
      </a>
      <section className="settings-card settings-about" aria-labelledby="setup-about-heading">
        <h2 className="settings-card-heading" id="setup-about-heading"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg> {t('setup.aboutTitle')}</h2>
        <p className="settings-about-version-row">
          <span>{t('setup.aboutVersion')}</span>{' '}
          <strong>{installedAppVersion ?? t('setup.aboutVersionUnavailable')}</strong>
        </p>
      </section>
      {subscription}
    </section>
  )
}

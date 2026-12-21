import { RaceSyncControl } from './RaceSyncControl'
import type { RaceSyncCoordinator } from '../services/sync/coordinator'
import type { AccountSession } from '../services/auth/types'
import type { Race, SailingDay } from '../types'
import { useTranslation } from '../i18n/LanguageContext'

type RaceLibraryGroup = {
  day: SailingDay
  races: Race[]
}

interface RaceLibraryProps {
  groups: RaceLibraryGroup[]
  onDeleteRace: (race: Race) => void
  onRenameRace: (race: Race) => void
  onExportRace: (race: Race) => Promise<void> | void
  syncCoordinator?: RaceSyncCoordinator
  syncAccount?: AccountSession
  recordingActive?: boolean
  exportingRaceId?: string | null
}

export function RaceLibrary({
  groups,
  onDeleteRace,
  onRenameRace,
  onExportRace,
  exportingRaceId = null,
  syncCoordinator,
  syncAccount,
  recordingActive,
}: RaceLibraryProps) {
  const { language, t } = useTranslation()
  const raceCount = groups.reduce((count, group) => count + group.races.length, 0)

  if (raceCount === 0) {
    return (
      <div className="race-library-empty">
        <h3>{t('library.emptyTitle')}</h3>
        <p>{t('library.emptyText')}</p>
      </div>
    )
  }

  return (
    <div className="race-library" aria-label={t('navigation.analysis')}>
      {groups.map((group) => (
        <section key={group.day.id} className="race-day-group" aria-labelledby={`race-day-${group.day.id}`}>
          <div className="race-day-heading">
            <h3 id={`race-day-${group.day.id}`}><svg className="race-library-icon" aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg>{formatDateHeading(group.day.date, language)}</h3>
            <span>{group.races.length} {t(group.races.length === 1 ? 'library.race' : 'library.races')}</span>
          </div>

          <div className="race-card-list">
            {group.races.map((race) => (
              <article
                key={race.id}
                className="race-library-card"
              >
                <div className="race-card-header">
                  <svg className="race-library-icon race-boat-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2v15M11 3 3 16h8M13 5l7 11h-7M2 19h20l-3 3H5z"/></svg>
                  <div className="race-card-main">
                    <span className="race-card-name">{race.name}</span>
                    <span className="race-card-time">{formatRaceDateTime(race.createdAt, language)}</span>
                    <span className="race-card-time">{t('library.startTime')}: {formatRaceTime(race.startGunTime, language)}</span>
                  </div>
                  <details className="race-card-menu">
                    <summary aria-label={t('library.actionsFor', { name: race.name })}>•••</summary>
                    <div className="race-card-actions" aria-label={t('library.actionsFor', { name: race.name })}>
                      <button type="button" onClick={() => onRenameRace(race)}>{t('library.rename')}</button>
                      <button type="button" onClick={() => onExportRace(race)} disabled={exportingRaceId !== null}>
                        {exportingRaceId === race.id ? t('library.exporting') : t('library.export')}
                      </button>
                      <button type="button" className="danger-action" onClick={() => onDeleteRace(race)}>{t('library.delete')}</button>
                    </div>
                  </details>
                </div>
                <div className="race-card-stats" aria-label={t('library.values')}>
                  <span><strong>{formatDuration(race.summary?.durationSeconds)}</strong><small>{t('library.duration')}</small></span>
                  <span><strong>{formatDistance(race.summary?.distanceMeters)}</strong><small>{t('common.distance')}</small></span>
                </div>

                <RaceSyncControl race={race} coordinator={syncCoordinator} account={syncAccount} recordingActive={recordingActive}/>

              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function formatDateHeading(date: string, language: 'sv' | 'en'): string {
  return new Intl.DateTimeFormat(language === 'sv' ? 'sv-SE' : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${date}T12:00:00`))
}

function formatRaceDateTime(value: string, language: 'sv' | 'en'): string {
  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return '--'
  }

  return new Intl.DateTimeFormat(language === 'sv' ? 'sv-SE' : 'en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatRaceTime(value: string | undefined, language: 'sv' | 'en'): string {
  if (!value) return '--'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '--'
  return new Intl.DateTimeFormat(language === 'sv' ? 'sv-SE' : 'en-GB', {
    hour: '2-digit', minute: '2-digit',
  }).format(date)
}

function formatDuration(durationSeconds: number | undefined): string {
  if (durationSeconds === undefined) {
    return '--'
  }

  const totalSeconds = Math.max(0, Math.round(durationSeconds))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
  }

  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

function formatDistance(distanceMeters: number | undefined): string {
  if (distanceMeters === undefined) {
    return '--'
  }

  if (distanceMeters >= 1852) {
    return `${(distanceMeters / 1852).toFixed(1).replace('.', ',')} NM`
  }

  return `${Math.round(distanceMeters)} m`
}

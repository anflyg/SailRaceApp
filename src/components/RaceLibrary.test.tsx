import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LanguageProvider } from '../i18n/LanguageContext'
import { syntheticRace } from '../services/sync/syntheticRace'
import { RaceLibrary } from './RaceLibrary'

describe('Race library presentation', () => {
  it.each(['sv', 'en'] as const)('shows existing race actions and sync availability in %s', (language) => {
    const race = { ...syntheticRace, isFavorite: true }
    const html = renderToStaticMarkup(
      <LanguageProvider language={language} setLanguage={() => {}}>
        <RaceLibrary groups={[{ day: { id: 'day', date: '2026-01-01', raceIds: [race.id] }, races: [race] }]}
          onDeleteRace={() => {}} onRenameRace={() => {}} onExportRace={() => {}} />
      </LanguageProvider>,
    )
    expect(html).toContain(race.name)
    expect(html).toContain('1 race</span>')
    expect(html).toContain('<details class="race-card-menu">')
    expect(html).toContain('aria-label=')
    expect(html).toContain(language === 'sv' ? 'Döp om' : 'Rename')
    expect(html).toContain(language === 'sv' ? 'Exportera' : 'Export')
    expect(html).toContain(language === 'sv' ? 'Radera' : 'Delete')
    expect(html).toContain(language === 'sv' ? 'Inte synkroniserad' : 'Not synchronized')
    expect(html).toContain('disabled=""')
    expect(html).not.toContain('favorite-badge')
    expect(html).not.toContain(language === 'sv' ? '>Favorit<' : '>Favorite<')
    expect(html).not.toContain('>Max<')
    expect(html).not.toContain('>Samples<')
    expect(html).not.toContain(language === 'sv' ? 'Öppna webbanalys' : 'Open web analysis')
  })
})

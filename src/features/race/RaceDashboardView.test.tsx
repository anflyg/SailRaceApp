import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LanguageProvider } from '../../i18n/LanguageContext'
import { translations } from '../../i18n/translations'
import type { CourseState, FilteredGpsReading } from '../../types'
import type { WindHeadingMeasurementResult } from '../../services/sensors/windHeadingService'
import { calculateRollPitchRelativeToCalibration } from '../../domain/motion'
import { RaceDashboardView } from './RaceDashboardView'

// Mounting the retired warning engine would reintroduce its countdown/background work.
vi.mock('./useLaylineWarning', () => ({
  useLaylineWarning: () => { throw new Error('Layline warnings must not run in Sailing') },
}))

const spoken = vi.hoisted(() => vi.fn())
vi.mock('./useSpokenInstruments', () => ({ useSpokenInstruments: spoken }))

const measurement = (headingDegrees: number): WindHeadingMeasurementResult => ({
  headingDegrees, selectedHeadingDegrees: headingDegrees, selectedHeadingSource: 'back-vector-row',
  qualityModel: 'core-motion-v1', sampleCount: 40, referenceFrame: 'true-north', quality: 'good', accuracyDegrees: 2, spreadDegrees: 1, nativeDebug: null,
})
const course: CourseState = {
  points: { startA: null, startB: null, kryss1: null, lans1: null },
  windHeadingDegrees: null,
}

const gps: FilteredGpsReading = {
  status: 'watching', error: null, latitude: 59.3, longitude: 18,
  accuracyMeters: 2, speedKnots: 5.5, courseDegrees: 42, courseReliable: true, vmgCourseReliable: true,
  timestamp: 1_700_000_000_000, nativeCourseDegrees: 42, positionCourseDegrees: 42,
  fusedCourseDegrees: 42, nativeSpeedKnots: 5.5, positionSpeedKnots: 5.5,
  fusedSpeedKnots: 5.5, sampleCount: 1, displayCourseDegrees: 42,
  presentationTimestamp: 1_700_000_000_000,
}

describe('RaceDashboardView instrument layout', () => {
  it('uses the displayed speed for live VMG while preserving the availability gate', () => {
    const now = Date.now()
    const fresh = { ...gps, timestamp: now, presentationTimestamp: now, speedKnots: 6, courseDegrees: 180 }
    const valid = { ...course, windHeadingDegrees: 180, windMeasurement: measurement(180) }
    const render = (reading: FilteredGpsReading, vmg: number | null) => renderToStaticMarkup(
      <LanguageProvider language="en" setLanguage={() => {}}>
        <RaceDashboardView course={valid} gps={reading} displayedSpeedKnots={3}
          liveRaceVmg={{ value: vmg }} compassDisplayMode="normal" laylineAlphaDegrees={90} />
      </LanguageProvider>)
    const html = render(fresh, -3)
    expect(html).toContain('>3,0</span>')
    expect(html).toContain('>-3,0</span>')
    expect(render(fresh, null)).toContain('>--</span>')
    expect(render({ ...fresh, courseReliable: false }, -6)).toContain('>--</span>')
  })

  it.each([true, false])('renders and supplies spoken VMG using displayed speed once, accepted=%s', accepted => {
    const now = Date.now()
    const valid = { ...course, windHeadingDegrees: 180, windMeasurement: measurement(180) }
    for (const sign of [1, -1]) {
      const reading = { ...gps, timestamp: now, presentationTimestamp: now, speedKnots: 2.3,
        courseDegrees: sign === 1 ? 180 : 0 }
      const html = renderToStaticMarkup(<LanguageProvider language="en" setLanguage={() => {}}>
        <RaceDashboardView course={valid} gps={reading} displayedSpeedKnots={3}
          liveRaceVmg={accepted ? { value: sign * 3 } : undefined}
          compassDisplayMode="normal" laylineAlphaDegrees={90} />
      </LanguageProvider>)
      const value = sign === 1 ? '3,0' : '-3,0'
      expect(html).toContain('>' + value + '</span>')
      expect(spoken.mock.calls.at(-1)?.[1].vmg).toBe(value)
      expect(Math.abs(Number(spoken.mock.calls.at(-1)?.[1].vmg.replace(',', '.')))).toBeLessThanOrEqual(3)
    }
  })

  it('explains unavailable VMG without changing the metric label', () => {
    const fresh = { ...gps, timestamp: Date.now(), presentationTimestamp: Date.now() }
    const render = (current: CourseState, currentGps = fresh) => renderToStaticMarkup(
      <LanguageProvider language="sv" setLanguage={() => {}}><RaceDashboardView course={current} gps={currentGps}
        compassDisplayMode="normal" laylineAlphaDegrees={90} /></LanguageProvider>)
    expect(render(course)).toContain('Vind ej satt')
    expect(render({ ...course, windHeadingDegrees: 90 })).toContain('Vindmätning underkänd')
    expect(render({ ...course, windHeadingDegrees: 90, windMeasurement: { ...measurement(90), referenceFrame: 'magnetic-north' } })).toContain('Inkompatibel nordreferens')
    const valid = { ...course, windHeadingDegrees: 90, windMeasurement: measurement(90) }
    expect(render(valid, { ...fresh, courseReliable: false })).toContain('GPS-kurs otillförlitlig')
    expect(render(valid)).not.toContain('vmg-unavailable-reason')
    const mismatch = renderToStaticMarkup(<LanguageProvider language="sv" setLanguage={() => {}}>
      <RaceDashboardView course={valid} gps={fresh} compassDisplayMode="normal" laylineAlphaDegrees={90}
        raceReference={{ course: { windDirectionDegrees: 180 }, windMeasurement: measurement(180) }} />
    </LanguageProvider>)
    expect(mismatch).toContain('Vinden skiljer sig från racets referens')
  })
  it('shows End race during an active recording', () => {
    const html = renderToStaticMarkup(<LanguageProvider language="sv" setLanguage={() => {}}>
      <RaceDashboardView course={course} gps={gps} compassDisplayMode="normal" laylineAlphaDegrees={90} recordingActive />
    </LanguageProvider>)
    expect(html).toContain(translations.sv['recording.stop'])
    expect(html).toContain('recording-stop-button')
  })
  it('keeps the instruments visible without a wind reference and does not show a recording control', () => {
    const html = renderToStaticMarkup(
      <LanguageProvider language="sv" setLanguage={() => {}}>
        <RaceDashboardView
          course={course}
          gps={{ ...gps, speedKnots: null, courseDegrees: null, displayCourseDegrees: null, courseReliable: false, timestamp: null, presentationTimestamp: null }}
          compassDisplayMode="normal"
          laylineAlphaDegrees={90}
        />
      </LanguageProvider>,
    )

    expect(html.match(/class="metric-value">--/g)).toHaveLength(3)
    expect(html).toContain('<span class="metric-label">VMG</span>')
    expect(html).not.toContain(translations.sv['recording.stop'])
    expect(html).toContain('—°')
    expect(html.match(/class="wind-cue-dot /g)).toHaveLength(6)
    expect(html).not.toContain('wind-cue-dot active')
    expect(html).not.toContain('wind-shift-marker')
    expect(html.match(/class="wind-shift-tick"/g)).toHaveLength(4)
    expect(html).toContain('wind-shift-center-tick')
    expect(html).toContain('race-instrument-footer')
    expect(html.match(/class="metric-box/g)).toHaveLength(3)
    expect(html).not.toContain('R +')
    expect(html).not.toContain('S -')
  })

  it.each(['sv', 'en'] as const)('labels the unavailable velocity instrument VMG in %s', (language) => {
    const html = renderToStaticMarkup(
      <LanguageProvider language={language} setLanguage={() => {}}>
        <RaceDashboardView course={course} gps={{ ...gps, speedKnots: null, courseDegrees: null }}
          compassDisplayMode="normal" laylineAlphaDegrees={90} />
      </LanguageProvider>,
    )
    expect(html).toContain('aria-label="VMG"')
    expect(html).toContain('<span class="metric-value">--</span><span class="metric-label">VMG</span>')
    expect(html).not.toContain(translations[language]['sailing.notSet'])
  })

  it('shows empty cues and the origin with an unreliable course', () => {
    const html = renderToStaticMarkup(
      <LanguageProvider language="sv" setLanguage={() => {}}>
        <RaceDashboardView
          course={{ ...course, windHeadingDegrees: 180, windMeasurement: measurement(180) }}
          gps={{ ...gps, courseReliable: false, displayCourseDegrees: null, speedKnots: null }}
          compassDisplayMode="normal" laylineAlphaDegrees={90}
        />
      </LanguageProvider>,
    )
    expect(html).toContain('180°')
    expect(html.match(/class="wind-cue-dot /g)).toHaveLength(6)
    expect(html).not.toContain('wind-cue-dot active')
    expect(html).not.toContain('wind-shift-marker')
  })

  it('keeps the accepted race marker and origin when current Course and sensors change', () => {
    const html = renderToStaticMarkup(<LanguageProvider language="sv" setLanguage={() => {}}>
      <RaceDashboardView course={{ ...course, windHeadingDegrees: 210, windMeasurement: measurement(210) }}
        gps={{ ...gps, courseReliable: false }} heading={{ degrees: null, timestamp: null }}
        raceWindReference={{ w0: 180, wvmg: 190 }} compassDisplayMode="normal" laylineAlphaDegrees={90} />
    </LanguageProvider>)
    expect(html).toContain('wind-shift-origin">180°')
    expect(html).toContain('class="wind-shift-marker" style="left:66.66666666666666%"')
  })

  it('uses wind-relative course only with a true-north origin and otherwise keeps the ordinary compass', () => {
    const renderHeading = (compassDisplayMode: 'normal' | 'wind-relative', windReferenceFrame: string) => renderToStaticMarkup(
      <LanguageProvider language="sv" setLanguage={() => {}}>
        <RaceDashboardView
          course={{ ...course, windHeadingDegrees: 90, windMeasurement: { ...measurement(90), referenceFrame: windReferenceFrame } as WindHeadingMeasurementResult }}
          gps={{
            ...gps,
            courseDegrees: 135,
            displayCourseDegrees: 135,
            timestamp: Date.now(),
            presentationTimestamp: Date.now(),
          }}
          heading={{ degrees: 135, timestamp: Date.now() }}
          compassDisplayMode={compassDisplayMode}
          laylineAlphaDegrees={90}
        />
      </LanguageProvider>,
    )

    expect(renderHeading('normal', 'true-north')).toContain('135°')
    expect(renderHeading('wind-relative', 'true-north')).toContain('225°')
    expect(renderHeading('wind-relative', 'magnetic-north')).toContain('135°')
  })

  it('places the six unlabeled tack cues between speed and heading, with the scale below the metrics', () => {
    const html = renderToStaticMarkup(
      <LanguageProvider language="sv" setLanguage={() => {}}>
        <RaceDashboardView
          course={{ ...course, windHeadingDegrees: 90, windMeasurement: measurement(90) }}
          gps={gps}
          compassDisplayMode="normal"
          laylineAlphaDegrees={90}
        />
      </LanguageProvider>,
    )
    const speed = html.indexOf('aria-label="Fart"')
    const dots = html.indexOf('wind-tack-cues')
    const headerCues = html.indexOf('wind-cue-dots header')
    const liftCues = html.indexOf('wind-cue-dots lift')
    const heading = html.indexOf('aria-label="Riktning"')
    const vmg = html.indexOf('aria-label="VMG"')
    const scale = html.indexOf('wind-shift-scale')
    expect(speed).toBeLessThan(dots)
    expect(dots).toBeLessThan(heading)
    expect(headerCues).toBeLessThan(liftCues)
    expect(heading).toBeLessThan(vmg)
    expect(vmg).toBeLessThan(scale)
    expect(html.match(/class="wind-cue-dot /g)).toHaveLength(6)
    expect(html).not.toContain('>Lyft<')
    expect(html).not.toContain('>Motvrid<')
  })
})

describe('wind-only VMG', () => {
  it.each(['magnetic-north', 'mock', 'missing', 'poor', 'unknown', 'ok', 'unstable', 'mismatch', 'stale', 'unreliable', 'unsupported'])('hides wind VMG and invalid scale for %s', (condition) => {
    const good = measurement(90)
    const windMeasurement = condition === 'missing' ? undefined : {
      ...good,
      referenceFrame: condition === 'magnetic-north' || condition === 'mock' ? condition : good.referenceFrame,
      quality: ['poor', 'unknown', 'ok', 'unstable'].includes(condition) ? condition : good.quality,
      headingDegrees: condition === 'mismatch' ? 91 : 90,
    } as WindHeadingMeasurementResult
    const currentTime = Date.now()
    const currentGps = { ...gps, courseDegrees: 90, displayCourseDegrees: 90,
      courseReliable: condition !== 'unreliable', vmgCourseReliable: condition !== 'unsupported', timestamp: currentTime - (condition === 'stale' ? 5_001 : 0),
      presentationTimestamp: currentTime - (condition === 'stale' ? 5_001 : 0) }
    const html = renderToStaticMarkup(
      <LanguageProvider language="sv" setLanguage={() => {}}>
        <RaceDashboardView course={{ ...course, windHeadingDegrees: 90, windMeasurement }} gps={currentGps} heading={{ degrees: 90, timestamp: Date.now() }}
          compassDisplayMode="wind-relative" laylineAlphaDegrees={90} />
      </LanguageProvider>,
    )
    expect(html).toContain('<span class="metric-value">--</span><span class="metric-label">VMG</span>')
    if (condition !== 'stale' && condition !== 'unreliable' && condition !== 'unsupported') {
      expect(html).toContain('wind-shift-origin">—°')
      expect(html).toContain('<span class="metric-value">090°</span>')
    }
    expect(html).not.toContain('wind-cue-dot active')
    expect(html).not.toContain('wind-shift-marker')
  })
  it.each([null, 42])('ignores legacy marks with wind %s and never offers VMC or layline', (windHeadingDegrees) => {
    const legacyCourse: CourseState = { ...course, windHeadingDegrees, windMeasurement: windHeadingDegrees === null ? undefined : measurement(windHeadingDegrees), points: {
      ...course.points,
      kryss1: { latitude: 59.31, longitude: 18, quality: 'good' },
      lans1: { latitude: 59.29, longitude: 18, quality: 'good' },
    } }
    const html = renderToStaticMarkup(
      <LanguageProvider language="sv" setLanguage={() => {}}>
        <RaceDashboardView heading={{ degrees: 42, timestamp: Date.now() }} course={legacyCourse} gps={{ ...gps, timestamp: Date.now(), presentationTimestamp: Date.now() }} compassDisplayMode="normal" laylineAlphaDegrees={90} />
      </LanguageProvider>,
    )
    expect(html).toContain(`<span class="metric-value">${windHeadingDegrees === null ? '--' : '5,5'}</span><span class="metric-label">VMG</span>`)
    expect(html).toContain('<span class="metric-value">5,5</span>')
    expect(html).toContain('<span class="metric-value">042°</span>')
    expect(html).not.toContain('VMC')
    expect(html).not.toContain('LAYLINE')
    expect(html).not.toContain('role="button"')
    expect(html).not.toContain('can-toggle')
  })
})

describe('tactical heading source', () => {
  it.each([0, 0.5])('shows HDG at %s knots while GPS VMG remains unavailable', (speedKnots) => {
    const now = Date.now()
    const html = renderToStaticMarkup(<LanguageProvider language="sv" setLanguage={() => {}}>
      <RaceDashboardView course={{ ...course, windHeadingDegrees: 90, windMeasurement: measurement(90) }}
        gps={{ ...gps, speedKnots, courseDegrees: 180, displayCourseDegrees: 180, courseReliable: false, timestamp: now, presentationTimestamp: now }}
        heading={{ degrees: 45, timestamp: now }} compassDisplayMode="normal" laylineAlphaDegrees={90} />
    </LanguageProvider>)
    expect(html).toContain('<span class="metric-value">045°</span>')
    expect(html).toContain('GPS-kurs otillförlitlig')
    expect(html.match(/class="wind-cue-dot /g)).toHaveLength(6)
    expect(html).toContain('−30°')
    expect(html).toContain('+30°')
  })
  it('hides a stale heading even when GPS course is valid', () => {
    const now = Date.now()
    const html = renderToStaticMarkup(<LanguageProvider language="sv" setLanguage={() => {}}>
      <RaceDashboardView course={course} gps={{ ...gps, timestamp: now, presentationTimestamp: now }}
        heading={{ degrees: 45, timestamp: now - 1501 }} compassDisplayMode="normal" laylineAlphaDegrees={90} />
    </LanguageProvider>)
    expect(html).toContain('<span class="metric-value">--</span><span class="metric-label">Riktning</span>')
  })
})

describe('restored calibrated attitude', () => {
  it('places FART below the large speed value and keeps signed R/S above it', () => {
    const render = (rollPitch: { rollDegrees: number; pitchDegrees: number } | null) => renderToStaticMarkup(
      <LanguageProvider language="sv" setLanguage={() => {}}><RaceDashboardView course={course} gps={gps}
        compassDisplayMode="normal" laylineAlphaDegrees={90} rollPitch={rollPitch} /></LanguageProvider>)
    const attitude = { status: 'watching' as const, error: null, motionAvailable: true, headingAvailable: true, timestamp: Date.now(), rollDegrees: 4, pitchDegrees: 38 }
    const calibrated = calculateRollPitchRelativeToCalibration(attitude, { rollDegrees: 10, pitchDegrees: 20 })
    const html = render(calibrated)
    expect(html).toContain('<small>R</small> -6°')
    expect(html).toContain('<small>S</small> +18°')
    expect(html.indexOf('sailing-roll')).toBeLessThan(html.indexOf('sailing-pitch'))
    expect(html.indexOf('sailing-pitch')).toBeLessThan(html.indexOf('class="metric-value">5,5'))
    expect(html).toContain('<span class="metric-value">5,5</span><span class="metric-label">Fart</span>')
    expect(render(calculateRollPitchRelativeToCalibration(attitude, null))).toContain('<small>R</small> —')
    expect(render(calculateRollPitchRelativeToCalibration({ ...attitude, pitchDegrees: null }, { rollDegrees: 10, pitchDegrees: 20 }))).toContain('<small>S</small> —')
    expect(render(null)).toContain('<small>S</small> —')
  })
})


describe('development race VMG projection', () => {
  it('renders the accepted runtime value even with a missing gun wind snapshot (D11)', () => {
    const now = Date.now()
    const render = (value: number | null) => renderToStaticMarkup(
      <LanguageProvider language="en" setLanguage={() => {}}><RaceDashboardView
        course={{ ...course, windHeadingDegrees: 180, windMeasurement: measurement(180) }}
        gps={{ ...gps, timestamp: now, presentationTimestamp: now }} raceReference={{ id: 'race', course: {} }}
        compassDisplayMode="normal" laylineAlphaDegrees={90} liveRaceVmg={{ value }} />
      </LanguageProvider>)
    expect(render(4.2)).toContain('<span class="metric-value">4,2</span>')
    expect(render(4.2)).not.toContain('vmg-unavailable-reason')
    expect(render(null)).toContain('<span class="metric-value">--</span><span class="metric-label">VMG</span>')
  })
})

it('renders PRO without exposing locked sailing values while preserving speed and speed speech', () => {
  const now = Date.now()
  const html = renderToStaticMarkup(<LanguageProvider language="en" setLanguage={() => {}}>
    <RaceDashboardView course={course} gps={gps} displayedSpeedKnots={2.5}
      liveRaceVmg={{ value: -7.3 }} heading={{ degrees: 251, timestamp: now }}
      compassDisplayMode="normal" laylineAlphaDegrees={90} onUpgrade={() => {}} />
  </LanguageProvider>)
  expect(html).toContain('>2,5</span>')
  expect(html).toContain('>PRO</button>')
  expect(html).not.toContain('251°')
  expect(html).not.toContain('-7,3')
  expect(spoken.mock.lastCall?.[1]).toEqual({ speed: '2,5', heading: null, vmg: null })
})

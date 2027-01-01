# TackWise Race

## Role

TackWise Race is the primary iPhone application used before, during and immediately after a sailing race. It provides race-relevant information with very high readability while recording telemetry for later analysis.

The existing application and current code are more evolved than the original concept specification. This document therefore captures stable product intent and must be refined against the actual app before detailed behaviour is treated as final.

## A1 Pure White visual design

Use a pure white (`#FFFFFF`) canvas across Setup, Course, Start, Sailing and Analysis. Use near-black primary text, neutral dark-gray secondary text and restrained neutral rules. Remove decorative page slabs, gradients, shadows and warm off-white surfaces. Retain semantic status colors and outlined, accessible control hit areas.

The five top-level destinations are Settings, Course, Start, Sailing and Race/Races. Present them as plain text tabs with a subtle blue underline on the selected tab. Preserve the navigation behavior and touch targets.

In Sailing, FART, RIKTNING and VMG remain the dominant values and retain their existing numeric font family, weight, form and responsive size. Remove separate metric tiles. Set each small, consistently styled label left-aligned below its value in a reserved row, so it cannot overlap the number. Keep the six wind-shift indicators and their established order, outlines, colors and calculations. The bottom wind scale spans the available content width and retains its original wind degree and ±30° range. Start, Sailing and Analysis offer the confirmed End race control while recording is active, regardless of countdown state. Analysis also shows recording status. Recording continues independently of the selected view.

## Course setup

New races use the A/B two-point start line and measured wind direction. Course retains the relevant schematic and wind measurement controls, but no longer offers K1/L1 mark buttons. K1/L1 are not used to prepare or execute new races.

Mark-dependent layline guidance and VMC are retired from active sailing. Setup retains Slagvinkel (including its existing local persistence and internal Alpha naming) for the wind instruments, but has no layline on/off control. Sailing always shows wind VMG, or the existing `--` placeholder without a wind reference; it offers no VMC switch. Normal races never run layline countdowns, play layline sounds or generate new layline-tack events, including when an older saved layline setting was enabled. Do not show the old K1/L1-dependent start-line advantage in Course. [PR #84 Decision 9](race-performance-change-decisions.md#decision-9--show-wind-based-start-line-advantage-in-course-2026-11-26) approves a planned replacement based on A/B geometry and initial approved wind, showing the favored A/B end and angular bias (or neutral). It supersedes the former prohibition on a replacement bias algorithm; PR #85 implements the local A/B geometry; release and physical validation remain outstanding.

Existing recordings, saved marks, layline events, VMC sample fields, exports/imports, sync and analysis contracts remain compatible. Historical mark-based leg analysis is retained when saved marks exist. Races without marks are valid configurations; the analysis UI explains that GPS/wind-based leg identification is not yet available. The product direction is to identify upwind and downwind legs after the race from GPS and wind; this change does not implement that algorithm or a data migration.

## Settings and app information

The **Vindinstrument** section includes one compact **Vindvridindikator grad/prick** stepper below Slagvinkel (English: **Wind shift degrees/dot**). It stores an integer from 2 to 10 degrees per dot in local app settings, defaulting safely to 5 for existing or invalid stored settings. Each red/green cue activates at S, 2×S and 3×S degrees, retaining the existing ±0.5° hysteresis. Changing the setting takes effect on the next valid HDG sample and does not reset tack reference or wind-instrument state.

The bottom of Settings shows a subtle **About TackWise** section after account controls. It identifies the product as **TackWise Race**, shows the installed iOS app version and build from `CFBundleShortVersionString` and `CFBundleVersion` (for example, `0.1.0 (74)`), and displays the tagline **Race smarter.** The app version is read from the installed native bundle, never inferred from the web package version. Browser and simulation builds show an unavailable state when native metadata cannot be read; they do not display a fabricated version. This is display-only and adds no stored race data or network traffic.

## Start

When the advisory Start setting is enabled, Free users retain GPS and start-line reliability explanations. TTL/BURN values and calculation-specific statuses require Pro access. Course retains poor endpoint recapture guidance.

The app provides a sailing countdown timer. The original concept supports 5, 4, 3, 2 and 1 minute presets, tap to start/pause and long press to reset. Current implementation details take precedence where already established.

Starting a countdown starts recording. Before the start gun, pausing, resetting or selecting a new countdown retains the same recording; resuming or restarting schedules a fresh start gun. After the gun, resuming the same countdown keeps the current recording, while starting a new countdown closes it and starts a new race. The End race confirmation must never pause the countdown or recording while open, including across the start gun and automatic view changes. Confirming End race in Start, Sailing or Analysis stops and resets the timer to the selected minutes, invalidates the countdown and saves the recording. Ending before the gun leaves the saved attempt without a start-gun time. Cancelling confirmation leaves timer and recording unchanged. Start shows the End race control whenever a recording is active, without a recording-status text.

Opening the app alone never starts a race. A background transition records a local checkpoint for an active recording without ending it; returning in the same process continues the race. On a new process start, a valid checkpoint from the previous process ends and saves its race at that checkpoint time, retaining all recorded samples and without initiating an upload. If no reliable checkpoint exists, pause adding race GPS samples and invalidate the old planned start until the sailor explicitly chooses Continue recording or End and save. iOS does not guarantee a callback at force quit, so closure may only be recognized at the next process start.

Start-related capability may progressively include distance/time to line, line bias and related start guidance.

## Racing view

During racing the interface prioritizes large, high-contrast, sunlight-readable information with minimal interaction. Core values include:
- speed in knots,
- course/heading,
- VMG,
- wind-relative course and the existing wind-shift instruments.

## Wind-relative course and wind-shift cues

**Approved product behavior; implementation is not implied by this specification.**

### Compass display and tack angle

Settings will offer the existing course display and a wind-relative course display. The latter uses the original wind-source heading (W) set in **Course** and the current filtered true-north boat heading (C). It uses the full 0–360° scale:

`relativeCourse = normalizeDegrees(C - W + 180°)`

Here C is the filtered Core Motion HDG and W is the original wind-source direction set in Course; both must use compatible north references. For W=180°, C=135° displays 135°, C=180° displays 180°, C=225° displays 225°, and C=0° displays 0°. Do not apply half the tack angle to this large direction value. Preserve the existing size and layout of FART, RIKTNING and VMG.

The Swedish setting label is **Slagvinkel** instead of Alpha. It means the full angle between the expected close-hauled courses on port and starboard tack. The full angle is used to calculate the expected course after a tack. Half the angle is used when estimating wind direction from a close-hauled course, with the appropriate tack sign. Keep the existing internal Alpha setting name. Retain legacy layline calculations for historical compatibility; active races no longer use layline guidance.

With no wind direction recorded in Course, wind-relative compass mode and wind indicators are inactive; the ordinary compass remains available. The selected compass display mode is saved between app launches.

### Tack-relative lift and header cues

Always show six unlabeled rectangular indicators in the Sailing view: three header indicators on the left and three lift indicators on the right, separated by a vertical divider. Red always means header and green always means lift, on either tack. Thin neutral outlines remain visible when inactive; active indicators fill with their color and retain a contrasting outline. With missing or unreliable course or a missing or incompatible wind reference, and during a tack or reference establishment, all color fills are off. Each step represents the selected S degrees: [0°, S) shows none, [S, 2S) one, [2S, 3S) two, and 3S° or more three. Apply the existing ±0.5° hysteresis around each threshold (S, 2S and 3S) to prevent flicker. S defaults to 5° and is configurable from 2° to 10° in Settings.

The indicators show change relative to a reference locked for the current tack. Interpret the signed course change for the current tack so the colors retain the same meaning on port and starboard. Assume the sailor holds a comparable close-hauled angle; the first version does not model every steering correction.

Use the wind heading set in Course as the original wind reference. For the first upwind leg, use the same 30-second reference-establishment process as after subsequent tacks. After a detected tack, turn off all dots. Once the tack is complete, wait 30 seconds before setting a new tack reference: seconds 0–20 allow the course to settle; seconds 20–30 provide samples for a circular mean using the filtered HDG. At 30 seconds, lock that mean as the new tack reference and reactivate the dots from zero. Keep the reference fixed for that tack. A further tack before completion restarts the process.

### Race wind references and live VMG

W0 is the first approved race-bound true-north wind origin. Wtactical is the continuously updated heading-derived tactical estimate used by the existing tack and red/green cue logic. Wvmg initializes from W0 and changes only on an eligible first-tack, opposite-tack or same-tack shift acceptance. On starboard, add half the configured full tack angle to the accepted mean HDG; on port, subtract it. Ordinary steering and rejected or interrupted acquisition leave the accepted Wvmg in place.

Under owner-approved D2/D12, a same-tack shift of at least 5° needs 5 seconds of confirmation, 20 seconds of settling and 10 seconds of circular-mean HDG samples with at most 3° angular spread. Fresh true-north HDG and supported GPS motion must agree on eligible upwind sailing. A return, unstable heading, maneuver, sensor loss or departure from the upwind sector cancels the tentative window. The live iOS path uses the new Wvmg for both VMG and the green D12 marker when a compatible GPS fix can use it. The red/green dot reference remains fixed on its original tack reference. Physical-device verification is outstanding.

The owner-confirmed example uses W0 = 000°, alpha = 80°, and an accepted stable port mean HDG = 050°. Wvmg = 010°, so the D12 marker is +10°. With displayed SOG = 4 kn and GPS COG = 045°, VMG changes from `4 × cos(45°) = 2.83 kn` using W0 to `4 × cos(35°) = 3.28 kn` using Wvmg. These values assume the existing wind and GPS eligibility gates pass.

The owner approved the tested race-scoped W0/Wvmg live path for the ordinary iOS build for the next TestFlight version on 2026-12-20, accepting remaining on-water validation and live-versus-recorded VMG limitations. Its state is in memory and recovery fails closed. Durable origin and reference history, approved durable recovery, and recording/export/analysis parity remain outstanding. The approved three-second Sailing presentation filter applies to displayed SOG and both live VMG paths; the GPS estimator, logging and Start use their existing inputs. Synthetic and native-simulator checks are documented in the Phase 2 evidence; physical sensor and on-water validation remain outstanding, including the same-tack extension.

### Wind-shift scale (D12)

The bottom scale shows the original accepted race wind heading, W0, at its center and spans ±30°. Once the race has initialized its VMG wind reference, the green marker shows the signed circular difference Wvmg − W0, clamped to the scale. The marker stays at its last accepted position as the boat steers or tacks, including when a GPS outage hides the VMG value. Before initialization the scale can show the approved Course heading as its origin. The marker appears when the race wind reference exists. This follows the behavior at `9d76ff1`.

The red and green tack indicators continue to use fresh filtered HDG independently of the VMG wind reference and GPS course. The tactical engine's continuous estimate still helps it identify the opposite tack and apply the upwind gate.

This is a course-based wind estimate, not a directly measured true-wind value. The live course and saved Course wind heading must share a north reference; withhold an estimate when that cannot be established. Use the circularly filtered HDG and circular angle helpers; angle differences and averages must handle 359°/0° wrap-around.

The first version does not add new persisted telemetry or cloud processing. Any later decision to save estimated shifts must first review the privacy inventory, export/deletion behavior and logging.

### Start-gated, upwind-only wind estimation and cross-view continuity

A sailor may calibrate wind in Course and then maneuver freely along or parallel to the start line. An approved Course wind measurement supplies the scale origin before the gun. All colored header/lift indicators stay inactive during prestart maneuvers. Do not use any prestart HDG samples to establish a tack reference.

Starting wind estimation and tack-reference acquisition requires **both** an approved Course wind measurement (the existing wind-quality/true-north gate) and the race countdown reaching its **0:00 start-gun event**. Starting the countdown, opening Sailing, or the later automatic tab switch do not satisfy the start-gun condition. If wind is approved only after the gun, the process begins then. On the first eligible upwind course, identify a stable tack using the existing 5-second candidate confirmation and then establish the reference using the existing 30-second procedure; an actual tack maneuver is **not** required on the first leg. Colored indicators remain off until the tactical tack reference is locked.

Wind estimation and active colored cues are permitted only on an identified, reliable upwind tack. The nominal **excluded half-plane is 90° through 270°, inclusive**, of the wind-FROM-relative course `normalizeDegrees(C - Wref)`, where 0° means sailing directly towards the wind and 180° means sailing directly downwind. Here C is the fresh filtered true-north HDG and Wref is the latest accepted wind estimate if available, otherwise the original approved Course wind heading, using compatible true-north references. **Do not confuse this gate with the existing large wind-relative compass formula** `normalizeDegrees(C - Woriginal + 180°)`, which has a different zero point. The entire excluded half-plane includes beam reaches as well as downwind sailing.

Within the excluded half-plane, do not update the wind estimate, acquire/lock a new tack reference, or fill red/green indicators. Retain the latest tactical estimate. Apply a small exit hysteresis around 90° and 270° so transitions back into the upwind half-plane do not chatter; entering the excluded zone must stop updates at the nominal boundary. Being outside the excluded half-plane is only a **necessary**, not sufficient, condition: all existing stable-tack, sample-quality, freshness and reference-establishment checks still apply. When returning from beam/downwind sailing to upwind, establish a new stable tack reference before resuming updates. During a tack or unavailable HDG, the tactical estimate also holds its last value and colored cues are off; use the existing safety/re-establishment rules when eligible again.

The instrument's transient runtime state and the start-gun eligibility gate must outlive individual tabs. Navigation among Setup, Course, Start, Sailing and Analysis preserves the latest tactical estimate, the locked tack reference, and any reference acquisition already in progress. The instrument can remain active after the gun regardless of which tab is visible. A **new approved Course wind measurement** invalidates the previous tactical tack reference. The race VMG wind reference follows its existing race lifecycle. Starting a new race resets its per-race activation/reference state as appropriate. Ending a race stops updates. Keep this state on-device only; this decision does **not** authorize new GPS/wind telemetry persistence, cloud processing, sensor streams or logs.

Acceptance examples: with approved wind FROM 180° and Slagvinkel 90°, a stable initial starboard close-hauled HDG near 135° can establish the first reference after the gun without a tack; a later course near 145° may fill lift indicators once valid. A downwind course of 0° yields wind-relative 180° and holds the last tactical estimate with no filled cues. Remaining on 135° before the gun must not start reference acquisition. Switching tabs during reference acquisition must not restart its timer.

### Current implementation behavior

The compass mode is stored with the existing local app settings. If the selected mode is wind-relative but the Course wind reference is absent or not marked `true-north`, the large direction value falls back to the ordinary filtered HDG. The wind indicator outlines and scale remain visible, with no indicator fills or estimated-wind marker until a compatible reference is available. The ordinary compass remains available.

The instrument consumes the fresh circularly filtered true-north Core Motion back-vector HDG. It adds no sensor stream and does not depend on GPS speed.

For a wind FROM 180° and a Slagvinkel of 90°, starboard is 135° and port is 225°. Expected course is W − Slagvinkel/2 on starboard and W + Slagvinkel/2 on port; wind estimated from course is C + Slagvinkel/2 on starboard and C − Slagvinkel/2 on port. Thus a starboard course change 135°→145° is a lift (green), while a port change 225°→235° is a header (red).

The initial tack candidate is the nearer of the two expected courses. It must remain within 15° for 5 seconds. During a tack, the detector uses the latest accepted wind estimate to predict the opposite course, adjusted by no more than 35° from the current tack's wind reference, and also accepts the original Course-based prediction as a fallback. Continuous wind estimation updates while circular course deviation from the locked tack reference is at most 35°. At exactly 35° it remains in the current tack; a transition may be suspected only above 35° and when course progress is consistent with the opposite tack. The ±20° wind corridor is supporting evidence only and cannot bypass this limit. A large deviation alone never confirms a tack: the opposite course must remain within 15° for 5 seconds. Returning within 15° of the previous tack cancels the transition; a transition that does not complete within 45 seconds returns to the previous tack with indicators off.

After the first confirmed tack and each confirmed subsequent tack, the reference-establishment clock starts. Seconds 0–20 are settling time; samples from seconds 20–30 form a circular mean. At least five samples with circular RMS spread no greater than 10° are required, and the mean must remain within 15° of the expected tack course. Otherwise the detector returns to seeking a stable tack. The accepted mean is locked for that tack and indicators restart from zero.

For the locked tack reference, course changes of S°, 2S° and 3S° add green lift or red header indicators according to tack; entries occur at threshold +0.5° and exits at threshold −0.5°. S is the locally stored 2°–10° Settings value (default 5°). A changed S applies on the next valid HDG sample without resetting the locked reference or wind state. The six indicators appear in one compact row between speed and direction; the wind scale is a separate narrow strip at the bottom. Indicator fills are off while transitioning, establishing a reference or lacking reliable course data; neutral outlines remain visible. The wind estimate is derived from course and Slagvinkel/2, updated from reliable course while within 35° of the locked tack reference, and held through a confirmed tack until the new 30-second reference is established using the circular course mean from seconds 20–30. The scale marker follows the accepted race VMG wind reference described in D12.

Only measurements explicitly marked `true-north` enable these instruments. Magnetic, mock, missing and unknown frames fail closed; no declination conversion is attempted. Tack state and inferred wind are runtime display state and are not added to race recording, cloud payloads or logs.

Sailing displays SOG with an exponential presentation filter using a three-second time constant and the elapsed time between accepted speed observations. An accepted stop displays immediately. Displayed live VMG uses the same smoothed speed. The filter remains active across tab changes and obeys the existing freshness gates.

Wind VMG, wind-relative course and wind-shift instruments require a matching finite wind heading and measurement metadata with `qualityModel: core-motion-v1`, `true-north` and `good` quality. `good` is a preliminary acceptance threshold, not a guarantee of physical angular accuracy. Live VMG projects the same accepted SOG shown on Sailing onto the applicable wind direction. It requires independently accepted SOG and position-supported COG with compatible observation times. The course fix must be at most five seconds old. It displays `--` immediately when that evidence is unavailable. Steady availability from 1.5 knots is the target. At lower speeds, VMG may appear when the displacement and uncertainty support the estimate. Acquisition and maneuver recovery can take more than ten seconds at low speeds. Without a usable wind reference, use the ordinary compass, show neutral indicators and an unset wind scale, and omit wind VMG. New race samples can therefore lack wind VMG; existing recordings and exports remain unchanged.

For wind capture, point the mounted phone/boat toward the wind and select Measure wind. Course collects four seconds and shows direction, stability/spread and VMG approval for accepted measurements. Failed collection shows inline diagnostics and retains any previous approved wind; rejected measurements do not show a VMG warning card. Spread indicates stability, not guaranteed absolute accuracy. A `core-motion-v1` true-north reference is shared by Course, Sailing, recording and wind-shift instruments; fresh reliable GPS is checked separately for VMG. Unmarked historical wind measurements may require remeasurement, without deleting other race data. Wind-shift start-gun and tack rules are unchanged.

New wind measurements use four seconds of Core Motion data and require at least 12 distinct, fresh samples spanning at least 2.5 seconds, with no gap above 0.75 seconds between accepted samples. Samples must use a consistent geographic north reference and matrix source. Circular spread must be at most 10°; this measures stability, not absolute direction accuracy. `CLHeading.headingAccuracy` is not required. Course explains insufficient data or instability and offers remeasurement. A saved approved `core-motion-v1` reference remains usable after an app restart, including when it contains fewer than 30 samples, provided its metadata remains valid. Unmarked historical wind references may require remeasurement; other race data and stored analysis remain unchanged. Saved post-gun race references remain locked.

## Approved sensor quality architecture and status

Position, scalar SOG, COG and HDG are independently estimated foundational
inputs with independent quality and freshness. A course change or an HDG
maneuver boundary can invalidate directional evidence, never scalar SOG. HDG
remains independent of SOG and COG availability. VMG, wind indicators and
Start TTL/BURN are consumers and apply their own quality/freshness policies.
The steady SOG accuracy target is ±0.3 kn; it is not a hard native-sample
rejection threshold.

For live TTL/BURN, horizontal accuracy up to 8 m is permitted by the approved
policy. Above 5 m, any displayed prediction must be marked approximate. This
policy is for live crossing only: the existing start-mark capture rules remain
unchanged. The Phase 2 implementation applies the 8 m live limit and retains
the scalar SOG observation when course evidence is lost. Physical verification
of the accuracy target and crossing quality remains open. The recording and export sections describe the later owner-approved heading and summary changes.

## Race recording

Race telemetry is recorded locally and must not depend on cloud availability. Recorded data may include timestamp, position, accuracy, speed, course over ground, heading, sensor-derived values, course configuration and race events.

During active native recording, store the existing optional `headingDegrees` only when the filtered true-north Core Motion heading is fresh at recording and within 1.5 seconds of the sample time. Use the existing GPS sample cadence, 1 Hz near the gun and 0.2 Hz otherwise. Omit unavailable HDG. COG remains an independent GPS field. JSON, CSV, GPX and explicit raw-v1 sync already support the optional field. See the [privacy review](../privacy/gdpr-processing-record.md#on-device-race-heading).

Raw recordings remain local until synchronization succeeds.

The first cloud flow follows [ADR-003](../architecture/decisions/adr-003-first-race-upload-and-sync.md): completed races remain locally available while authenticated prepare/upload/finalize runs opportunistically. Interrupted sync returns to a persistent queue; entitlement rejection blocks only cloud acceptance; permanent validation failure never deletes the local recording.

## After race

The iPhone app should provide a lightweight summary and sync status. Detailed analysis belongs primarily in TackWise Analysis.

After a recorded gun, duration, distance, speed and sample count summarize the post-gun window through recording end or the latest eligible sample. Without a recorded gun, they cover the recorded session beginning with its first sample. Average speed is time-weighted between consecutive eligible samples with valid speeds. Prestart samples remain in the full track and exports.

CSV retains the legacy `elapsedSeconds` column and its original values for existing readers. Use the appended `elapsedFromRecordingStartSeconds` for one continuous clock or `elapsedFromGunSeconds` for signed race time, blank when there is no gun. JSON `appVersion` and `buildNumber` identify the exporting native bundle. Optional `recordingStartApp` identifies the installed bundle that began a new recording when available. It does not imply the same bundle continued or exported the race. Older recordings without that provenance keep it unknown.

## Approved planned race-performance changes — 2026-11-26

[PR #84's decision register](race-performance-change-decisions.md) records product requirements D1–D12; the three-second Sailing speed filter is a separate owner-approved follow-up. They are approved product direction, with implementation status tracked separately in the delivery plan: separate initial/tactical/accepted VMG wind, single-tack stable recalibration, post-race voluntary tack-angle feedback, preserved live wind/VMG presentation, offline fallback/recovery, minimized analysis history, bow-origin start calculations, calibrated R/S at the upper left/right of Sailing without boxes, A/B wind-based Course advantage, and later web tack/gybe analysis. **Decision 11 additionally approves a first post-gun W0 only when the race had no valid wind at the start:** a later approved Course wind may begin wind VMG from its effective time, without altering the original gun-time snapshot or old GPS samples. The exact versioned origin/recovery design is still proposed in ADR-010 and requires G1/G3 review. Existing implementation descriptions elsewhere in this file remain baseline descriptions until separately reviewed implementation. No new live wind controls, DTL display, R/S telemetry or higher recording rate is approved.

See the [technical design and acceptance matrix](../architecture/race-performance-technical-design.md), proposed ADR-010/011/012 and [dependency-ordered Codex plan](../architecture/race-performance-codex-plan.md). Technical, contract, security/privacy and release decisions remain explicit gates.

## Non-functional requirements

- Offline-first for race-critical functionality.
- High contrast and sunlight readability.
- Screen behaviour suitable for active sailing use.
- Minimal interaction while sailing.
- GPS/race data treated as personal data.

### Ban- och vindmetadata för en inspelning

Under förstarten uppdateras det aktiva racets sparade startlinje och vindmätning när användaren ändrar eller rensar Bana, även när nedräkningen är pausad. Omsynkronisering behåller race och prover. Efter startskottet låses racets referens; aktuell vind som skiljer sig från den sparade referensen ger ingen vind-VMG i nya prover. Efter appomstart återställs den sparade banan först när användaren väljer Fortsätt, och inga prover registreras före valet. VMG-vyn visar en kort orsak när vind eller GPS inte kan användas. En godkänd mätning garanterar inte vinkelprecision.

### Race performance Phase 1 (D7/D8/D9)

Setup provides a locally saved phone-to-bow distance of 0–15 m (default 0, entry step 0.1 m). Tap A/B when the **bow** is at the physical mark. New captures save phone GPS plus the forward offset along current reliable true-north HDG once; at zero distance capture needs GPS only. Positive-distance captures fail without that HDG. GPS must be at most five seconds old, and HDG uses the existing 1.5-second expiry and three-second filter. These limits do not guarantee simultaneous or accurate physical observations.

Saved and recovered coordinates are used as stored, including legacy endpoints. Distance edits never move them: clear and recapture A/B if correction is needed. No automatic endpoint migration or track correction occurs. TTL/BURN use the live bow position, preserving GPS COG/SOG projection; at zero distance they use the GPS position directly and do not require HDG. Positive distances require current reliable true-north HDG for the bow offset; otherwise both display `—`. Start uses a responsive estimate from current GPS SOG/COG and short position history. Fresh Core Motion HDG changes and sharp GPS course changes can invalidate pre-turn evidence immediately. A supported post-turn fix can restore TTL and BURN as soon as it arrives, with a target of one to three seconds after a maneuver when fresh evidence permits. Sailing VMG continues to use its own stability policy. Live GPS position accuracy can be up to 8 m and TTL requires at least 1 knot. Any supported crossing above 5 m is approximate. When a supported crossing has substantial uncertainty, the approximate status appears below the TTL and BURN values. This includes cases where horizontal GPS error could move the projected path beyond an endpoint of the finite line. Unsupported motion clears both values, with separate missing-speed and missing-course messages. Outside line indicates a valid projection that misses the finite A/B segment ahead. BURN is the countdown minus the displayed TTL.

Course uses its original approved true-north wind-FROM measurement and A/B geometry for Start advantage. Show the upwind A/B end and rounded whole-degree bias; bias <=2° is neutral. Withhold missing, rejected or poor-quality inputs, degenerate lines (<1 m) and unsupported geometry (>10 km, near-polar or dateline-spanning). Poor endpoint quality receives recapture guidance. This does not remove GPS uncertainty or guarantee a legal start.

Sailing restores calibrated R left and S right above speed, flanking FART, with plain secondary text and placeholders before calibration or without values. It reuses Setup's session zero and gravity-axis signs. No extra sensor stream, R/S persistence, logging, Wvmg change or raw-v1 change is introduced. Native mounted-device and on-water verification remains required before release.


## Owner-approved release refinements

- In Settings > Sailing instruments, **Show TTL and BURN** is saved locally
  and defaults to off, including for existing installations without the
  preference. Each activation requires confirmation of the Swedish or English
  advisory on GPS, speed, maneuver and start-line uncertainty and the need for
  the sailor’s own judgment. Turning it off hides both estimates and their
  status messages. The countdown, GPS accuracy and recording controls remain
  available. When enabled, the existing approximate status identifies
  uncertainty below the values, which are shown without the `≈` prefix.
- Enabled speech and start audio use iOS foreground playback in Silent mode.
  The existing settings, speech cadence, audio formats, queue, system routing
  and start timing continue to apply. Physical iPhone speaker and AirPods
  checks are required before public release.
- Sailing uses black for the VMG label and larger R and S labels and values
  within the existing layout. All other Sailing elements retain their
  geometry and presentation.

## Race library presentation (owner-approved)

The iPhone navigation calls the saved-race destination Race (Swedish) or Races
(English). It presents the library directly in date groups with name, date,
start time, duration, distance and the existing per-race synchronization state
and action. Rename, export and delete remain available in each race's action
menu. Favorite metadata and analysis implementations remain intact while their
controls are hidden from this presentation. Recording controls, offline behavior,
local data, sync permissions and warnings remain unchanged. Global synchronization
and web-analysis navigation are not presented unless already supported by an
approved implementation.

# Phase 2 — local race-scoped VMG

Worktree: `/private/tmp/tackwise-performance-phase2`; branch:
`feat/race-performance-phase2`. Stacked on PR #85 / `4821a5ddd15bc46678ad30c12dff073188989609`.
Freshly fetched main: `7a7f7ef3a8224b8df1d923562b309bb26c6d3d30`.
Inputs: PR #84 at `0e4480e362935b6dff4fafef37a3b470fcd46c3e`, D1–D5/D11,
proposed ADR-010 and Phase 2 delivery plan. Neither PR #84 nor #85 is modified.

## Owner approval and ordinary iOS activation — 2026-12-20

The owner approves the tested live Wvmg runtime for the ordinary iOS build for the next TestFlight version, accepting the outstanding on-water and live-versus-recorded VMG limitations. The runtime remains transient and recovery fails closed. No new history, persistence, telemetry, API, recording or export changes are authorized. The earlier development-only activation statements below describe the historical builds when they were tested.

## Behavior and deliberate live-only limits

- `RaceVmgWind` owns separate W0 and accepted Wvmg in memory. Initialize at a
  newly recorded gun from the approved gun-time wind. Duplicate gun callbacks
  cannot restart acquisition or rebind wind.
- Reuse `stepWindInstrument` in an independent instance: the same five-second
  tack confirmation, 20-second settling / 10-second circular-mean sampling,
  sample count, spread, sector and timestamp gates. Consume only the successful
  establishment-to-steady transition, once per fresh acceptance timestamp.
  Starboard adds current alpha/2; port subtracts it. Wtactical's implementation
  and red/green cues remain unchanged; the D12 scale uses accepted Wvmg − W0.
- A changed alpha resets pending acquisition through the existing engine;
  accepted Wvmg stays frozen. A no-op write does not reset. Steering, tack,
  downwind, HDG loss and rejected acquisitions preserve accepted Wvmg.
- Live VMG uses GPS SOG/COG with the approved Sailing speed presentation filter
  and existing reliability,
  freshness and speed gating. HDG drives acquisition, never the VMG projection.
  Delayed GPS older than the current accepted reference is withheld; no reference
  history is invented to calculate earlier samples. Nothing is backfilled.
- D11: only a successful Course approval callback may bind a first late W0,
  once, with a runtime effective time. Reading/restoring Course cannot do this.
  The gun snapshot and recorded samples remain intact. Later incompatible Course
  edits withhold live VMG without replacing W0/Wvmg; compatible Course restores
  availability subject to normal GPS gates.
- State lives above tabs. Visibility/pagehide discards acquisition; foreground
  starts with fresh sensor evidence. Accepted wind stays in memory.
- **Explicit safe fallback:** no derived state, late origin or checkpoint is
  persisted. Restart and explicit Continue withhold this development VMG for the
  rest of that race, including late-origin binding. They never infer W0 from
  restored Course. End clears it; a newly recorded gun initializes a new race.
  Account context changes invalidate the runtime, including sign-out and an
  ambiguous initial/sign-in context; returning to that owner does not revive
  it. Same-owner validation on Setup remount preserves state; an initially
  ambiguous restore cannot start it. Unsigned live races use a process-local context, never durable ownership.
- **Production activation is blocked by `import.meta.env.DEV`.** Ordinary web /
  native production builds retain the original VMG path. No production flag can
  opt in. Recovery/owner policy and durable origin require G1/G3 review; logger,
  export and web analysis still use their old wind reference. No parity or release
  readiness is claimed. Physical sensor/on-water testing is deferred until after
  Phases 1 and 2, as instructed, and remains required before release.

Security/privacy/CRA/GDPR: no new telemetry, sensor stream, durable personal data,
retention, API, contracts, raw-v1, cloud permissions or network requirement.
No GPS payload, owner identifier, token or secret is logged by this change.
Transient origin/reference data disappears on process termination. This evidence
is not compliance approval; ADR-010 remains proposed and storage is deferred.

## Validation — 2026-11-26

- `npm ci --ignore-scripts --offline`: passed.
- Focused wind/reference/dashboard/GPS/HDG tests: passed, 89 tests.
- `npm test -- --reporter=dot --maxWorkers=2`: 592 passed, one unrelated existing
  `raceExport.test.ts` failure: expected build `14`, project parser reads Watch
  target build `1`. No export/build-number changes or test bypass were made.
- `node scripts/check-race-vmg-lifecycle.mjs`: passed. Real hook with synthetic
  input: 5+30 s acquisition, tab switch during acquisition, frozen steering VMG,
  alpha change, background/foreground pending reset, reacquisition and explicit
  recovery invalidation. No browser errors. Existing duplicate WindHeading plugin
  registration warnings appear when dynamically importing the synthetic harness.
- `npm run build`: passed; existing >500 kB chunk advisory remains.
- `git diff --check`: passed.

### Native Build and Run in the implementation worktree

Built a **development** web bundle with `NODE_ENV=development npm run build`,
then ran `npx cap sync ios` in this worktree so the new VMG code is enabled in the
simulator bundle. Restored only Capacitor's generated iOS platform bump (16 back
to the tracked 15); no native project/configuration change is included.
Opened `/private/tmp/tackwise-performance-phase2/ios/App/App.xcodeproj` in Xcode.

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'platform=iOS Simulator,id=D670449D-FD8E-4DFB-9412-C1BDC7733D81' \
  -derivedDataPath /private/tmp/tackwise-performance-phase2-derived \
  CODE_SIGNING_ALLOWED=NO build
```

**BUILD SUCCEEDED**, Xcode 27.2, iPhone 17 Pro / iOS 26.5. Installed the resulting
`Debug-iphonesimulator/TackWise Race.app` and launched `com.anflyg.sailraceapp`
(final launch PID 2652). [Observed native Setup UI](native-run.png), behind the first-run
location prompt. No permission was accepted. Simulator is unavailable to the UI
controller, so native interaction beyond launch/render and native sensor behavior
are **not verified**. Full log: `/private/tmp/phase2-native-build-final.log`.
The final ordinary production web build also passed with activation disabled.

Next safe action: review this stacked draft and the conservative recovery fallback;
keep production blocked until separately approved recovery and logger parity are
implemented. Resolve the export fixture issue separately. Perform the deferred
physical-device/on-water acceptance after Phases 1 and 2; do not release by implication.

## Consolidated correction after the physical iPhone test

The physical run found SOG at 1.5 kn with a retained 1.9 kn VMG, missing VMG at 2.6 kn, and 62 seconds of unchanged fused COG with no current course evidence. TTL/BURN could show outside line on missing COG. Setup’s bow-offset guidance overlapped the wind-instrument section. The diagnostic observed 1,206 native locations, 1,206 bridge receipts, 1,204 processed fixes and 0.47 Hz with the old cumulative timing. The 1.5 kn samples reported average native speed/course uncertainties of 1.18 m/s and 42°. These are findings from the earlier build.

The corrected build processes fixes before React coalesces renders. A fix updates one SOG/COG estimate and its evidence timestamp. Stale, duplicate and out-of-order fixes cannot refresh it. The adaptive east/north position fit uses elapsed time, rejects inconsistent fits and resets at gaps or observed HDG maneuver boundaries. A qualified and corroborated native observation can refine the estimate. Both live VMG paths project the displayed SOG and clear immediately when current evidence is absent. The production Wvmg gate and wind-reference acquisition are unchanged. TTL/BURN preserve finite-segment projection and the existing zero and positive bow-offset rules, with separate missing-speed and missing-course messages. Setup’s bow instructions wrap and scroll with their control.

The existing opt-in, DEBUG-only iOS source forwards the batch’s locations in timestamp order. Its watch starts in the foreground, stops on background or disposal, and resumes with a new web watch. A superseded watch cannot stop a later one. Setup displays native callbacks, locations and batches, bridge receipts, processed/duplicate/out-of-order/invalid counts, delay and gap aggregates, active-time rates and per-speed accuracy summaries. Stats and motion history are in memory. Race recording, export fields, release-bundle GPS source, cloud paths and privacy retention are unchanged. No real GPS traces are included in this PR.

### Verification

See [deterministic GPS and VMG simulation](../../deterministic-gps-vmg-simulation.md) for the rendered-motion protocol, availability and recovery results.

Native Build and Run succeeded with Xcode 27.3 on an isolated iPhone 18 Pro simulator (iOS 27.3), from `ios/App/App.xcodeproj` in the Phase 2 worktree. Setup rendered the wrapping bow instructions above the wind section. After a foreground/background cycle and synthetic route injection, Setup reported 49 native locations, 49 bridge receipts and 49 processed fixes with zero unaccounted receipts. The simulator sent individual callbacks. The browser batch test exercised multiple chronological fixes per render, including duplicate and out-of-order rejection. The simulator counts are smoke-test evidence, not measurements of iPhone sensor accuracy or cadence.

The signed Debug build command below completed for a connected iPhone 15. It produced the normal application bundle and did not install it. Production activation and simulator isolation were checked with the production and isolated full-race builds. The upload compatibility regression ran against the pinned API and contracts revisions.


Automated verification passed for all 639 Vitest tests, the five pinned upload compatibility tests and the nine-scenario sailing simulation suite. Browser checks covered the two live VMG paths, W0/Wvmg reference changes, full countdown-to-finish, recovery, start resynchronization, wind and Course metadata, Setup wrapping and TTL/BURN rejection and expiry.

### Signed iPhone test build

From the Phase 2 worktree on the Mac with the connected iPhone and local development signing, run:

```sh
TACKWISE_GPS_DIAGNOSTIC=1 TACKWISE_IOS_BUILD_ONLY=1 npm run ios:vmg-test
```

This selects a physical iPhone, builds development web assets, copies them without regenerating the native Swift package, and builds the Debug app. Build-only mode leaves the installed app and its race recordings alone. On-water behavior and callback cadence of the correction require physical testing.

## Latency-critical Start follow-up

Start now uses a separate transient motion estimate from the shared GPS fixes and Core Motion samples. The [technical design](../../architecture/start-motion-estimation.md) and [product behavior](../../product/tackwise-race.md#race-performance-phase-1-d7d8d9) document position confidence, maneuver boundaries, finite-line projection and approximate TTL/BURN. Sailing still uses the established VMG motion estimator.

| Approach SOG | Countdown remaining at maneuver | First usable post-turn fix |
| --- | ---: | ---: |
| 1.5 kn | 15 s | 1st |
| 2.6 kn, native uncertainty unavailable | 10 s | 2nd |
| 4 kn, position only | 8 s | 2nd |
| 6 kn, first post-turn native COG frozen | 5 s | 2nd |

The rendered Start regression used one-second GPS fixes and two simulated raw HDG observations between fixes. It verified that the maneuver boundary clears the displayed projection before the next GPS update and that the recovered TTL is within one second of synthetic ground truth. It also checked acceleration, explicit approximate labels, BURN math, and five-second GPS expiry. These results establish simulator behavior at the tested cadence. Hardware cadence and on-water reliability remain to be verified.

The rendered instrument suite covered both Sailing VMG paths, W0/Wvmg changes, complete race and recovery, countdown resynchronization, Start rejection and expiry, Setup, and wind instruments. The production web build and simulator asset isolation check passed.

Xcode 27.3 built and ran the follow-up on the isolated iPhone 18 Pro simulator. Setup showed 20 synthetic fixes at each stage (native, bridge, processed) with zero unaccounted bridge receipts. The same worktree produced a signed Debug iPhone 15 build using the build-only command above. The signed bundle passed signature verification in a disposable copy. The connected iPhone app and its recordings were left untouched.

## Independent scalar SOG and live Start position quality

Implementation under test is `233c322663f107e13e769720b75dfaa8247146e4`.
The Phase 2 worktree was based on `origin/main` at `7a7f7ef`.

Position, scalar SOG, GPS COG and Core Motion HDG now have separate evidence
and validity. Scalar SOG uses native speed with light elapsed-time filtering.
Supported displacement can supply missing speed or correct sustained native
disagreement. A held speed keeps its original observation timestamp and may
remain visible for up to four seconds. VMG requires current speed and
position-supported course and projects the same SOG as the Sailing display.
Direction changes can restart course evidence while FART continues.

Start uses current accepted GPS speed and its own responsive course policy.
Useful uncertain projections, including every displayed crossing above 5 m
through 8 m horizontal accuracy, show the approximate indication. Above 8 m
the live position is rejected. Capture quality, finite A/B geometry, bow
compensation, the 1 kn TTL floor and countdown minus displayed TTL all retain
their existing rules.

### Local export replay

The available iPhone export contained 112 samples and 59 before the gun.
It is a different recording from the reported 90-sample run (90 native SOG,
4 filtered SOG, and no displayed TTL/BURN). The 90-sample export was not
provided. The local replay used the saved positions, timestamps, accuracy,
native GPS speed/course and line coordinates through the motion estimators
and shared Start calculation. The export lacks the continuous HDG,
native uncertainty, bow offset, render history and raw callback cadence.
The replay used 0 m bow offset and no HDG. A separate sensitivity replay
assigned 1.18 m/s and 42° to each fix as synthetic uncertainty assumptions.

| Replay | Before SOG | After SOG | Before TTL | After TTL |
| --- | ---: | ---: | ---: | ---: |
| Export as observed, uncertainty omitted | 112/112 | 112/112 | 0/59 | 0/59 |
| Injected reported-range uncertainty | 42/112 | 112/112 | 0/59 | 0/59 |

Before the fix, the 5 m gate rejected 51 prestart fixes. After the fix,
both replays rejected 42 as below the speed floor. In the observed replay,
15 lacked supported course and two missed the finite line. In the uncertainty
sensitivity replay, 13 lacked supported course and four missed the line.
This export contains no supported crossing in the tested replay. The
positive crossing evidence comes from independent synthetic tracks.
Only aggregate results appear here.

### Deterministic rendered checks

The extended Start check tested 0, 0.5, 1, 1.5, 2, 2.5, 3, 4 and 6 kn
at 3, 5, 6, 8 and 8.1 m horizontal accuracy, with 1.18 m/s and 42°
reported native uncertainties. Clean and noisy runs each rendered 405 SOG
observations, including late turns and irregular 0.8/1.1 second fixes.
Availability was 405/405 in each run, with zero consecutive dropouts.
Maximum displayed SOG error was 0 kn clean and 0.2 kn with correlated
position noise, independent speed noise and bias, and course noise.
There were zero observed crossings in the matrix below the speed floor,
above 8 m, or without a forward finite-line crossing in synthetic truth.
Existing Start cases recovered on fix 1 at 1.5 kn and fix 2 at 2.6, 4
and 6 kn, within one second of synthetic TTL, with 5–15 seconds remaining.
They include missing accuracy and native course, frozen COG and acceleration.

The separate deterministic Sailing check retained the stationary, stale
speed, missing COG, correlated noise, GPS gap, acceleration/deceleration,
gradual turn, tack, gybe, and chronological batch controls. At 1.5 kn,
VMG was available 61/61 in steady, reverse-sign, missing-native-COG and
noisy steady tests. Tack and gybe recovery took 13 synthetic seconds.
At 1 kn, steady availability was 61/61 and noisy was 58/61, with 19-second
tack and gybe recovery. The checks found zero sign or displayed
VMG/SOG bound violations on the applicable samples and no stationary VMG.

### Native verification and iPhone artifact

Xcode 27.3 built the app from `ios/App/App.xcodeproj` on the isolated
iPhone 18 Pro simulator. Native race runs used the real AppShell, Course,
Start and Sailing views, recording and ZIP serializer. A disposable
simulator-only bundle supplied synthetic fixes at the existing GPS
ingestion boundary, heading samples at the existing tactical heading
reader, and an approved synthetic wind measurement via the Course control.
Its virtual race clock advanced one second per step. It never entered
the normal simulator or signed iPhone artifact. These runs exercise native
WebKit rendering and integration; physical sensor accuracy and timing
remain separate.

| Native scenario | Bow offset | First TTL/BURN after late turn | Sailing SOG | Positive / negative VMG | Saved samples |
| --- | ---: | --- | ---: | ---: | ---: |
| 2.5 kn walking speed | 0 m | First fix, 11 s to gun, ≈6 s / ≈+5 s | 247/247 | 151 / 50 | 129 |
| 5 kn sailing speed | 4 m | First fix, 11 s to gun, ≈8 s / ≈+3 s | 247/247 | 168 / 59 | 129 |
| 1.5 kn with noise and interruptions | 0 m | Third fix, 9 s to gun, ≈4 s / ≈+5 s | 244/247 | 120 / 41 | 120 |

Each race used captured A/B marks about 120 m apart and an approved Course
wind reference. The sequence included an early straight approach, parallel
or moving-away controls, the late turn, start gun, automatic Sailing view,
upwind reference acquisition, multiple tacks, wind indicator and scale
changes, downwind gybe, and confirmed End race. Each exact race ID had a
saved start and end and produced a ZIP containing its export files. The
noisy race lost GPS and heading during scripted interruptions. FART
expired four seconds after the last accepted speed and had a three-second
continuous dropout during the seven-second sailing gap. It returned at the
first new fix while VMG waited for supported COG. Both clean races had zero
SOG dropout during turns. All three had zero rendered VMG/SOG bound
violations and all showed filled cues and a scale change. The time sequence
of screenshots and per-second rendered values is available locally at
`/private/tmp/tw-native-race-runner/evidence-run`.

Final checks passed: 639 Vitest tests, TypeScript, all nine sailing simulation
scenarios, eleven rendered checks, five pinned upload compatibility tests,
production build, and the isolated simulation asset guard. The normal native
app built and launched separately. The signed iPhone 15 Debug bundle was
built with the following command and its signature verified. The command
does not install the bundle.

```sh
TACKWISE_GPS_DIAGNOSTIC=1 TACKWISE_IOS_BUILD_ONLY=1 npm run ios:vmg-test
```

For an approved device installation, the same script uses its install and
launch path when invoked as `TACKWISE_GPS_DIAGNOSTIC=1 npm run ios:vmg-test`.
That path was not executed in this verification. It uses the existing app
identifier. The missing 90-sample replay, physical sensor accuracy and
on-water behavior remain open. The signed artifact is not a request for
another physical walking test.

### Physical 90-sample export replay

The supplied 1353 export contains 90 chronological samples and a saved
finite start segment approximately 26.1 m long. Its recording has native SOG
in 90/90 samples and recorded fused SOG in 4/90. It contains horizontal
accuracy, but no per-sample native speed accuracy, course accuracy, or HDG.
The stored endpoints contain coordinates without capture-quality metadata.
The export does not establish phone-to-bow offset or the live instrument
state. Replay uses zero bow offset and treats endpoint quality as unknown.
It evaluates the saved finite segment using the actual sample positions,
timestamps, native SOG and COG, and horizontal accuracy.

| Replay at each sample | Old estimator 0316fac | Corrected estimator 233c322 |
| --- | ---: | ---: |
| SOG available, accuracy fields omitted | 90/90 | 90/90 |
| SOG available, synthetic 1.18 m/s and 42° uncertainty | 14/90 | 90/90 |
| Prestart approximate TTL/BURN, omitted accuracy | 5/61 | 5/61 |
| Prestart outside finite line, omitted accuracy | 19/61 | 22/61 |
| Prestart course unavailable, omitted accuracy | 9/61 | 14/61 |
| Prestart below minimum speed, omitted accuracy | 0/61 | 20/61 |
| Prestart position unreliable, omitted accuracy | 28/61 | 0/61 |

The five approximate predictions are calculated forward-ray intersections
with the saved 26.1 m segment, using the estimator's available motion
evidence. The 22 outside-line outcomes are valid projections that miss
the finite segment ahead. The remaining 34 corrected outcomes are
unsupported course or speed below the TTL floor. No TTL was forced in
those cases. Across all 90 fixes, 37 horizontal accuracies were at most
5 m and 53 were above 5 m through 8 m. The replay cannot establish the
physical accuracy of the predicted intersections or the effect of a
positive bow offset without concurrent HDG. Its five predictions do not
prove what the iPhone displayed during the original recording.

The native uncertainty values used in the second SOG row are synthetic
sensitivity inputs taken from an earlier reported observation, not values
present in this export. The old omitted-accuracy replay therefore does not
reproduce the four recorded fused speeds. Its uncertainty sensitivity run
produced 14/90 SOG rather than 4/90. These differences leave the exact
historical sensor inputs and live outage unreconstructed. The corrected
results support the agreed synthetic and replay acceptance checks; actual
device sensor behavior and crossing accuracy remain for physical testing.

### 1504 follow-up and D12 baseline audit

The 1504 export was subsequently supplied and replayed as described below. The
available 1353 export was replayed locally with native COG deliberately
removed as a surrogate. With the current three-second estimator it yielded
0/61 prestart TTL predictions. With the isolated adaptive candidate it yielded
6/61 approximate predictions, 17 finite-line misses, 18 unsupported courses
and 20 below the speed floor. Both runs had SOG on 90/90 fixes. The replay
used zero bow offset and no HDG because continuous HDG was absent from the
available export. This surrogate does not reproduce the 1504 recording.

The comparison against `9d76ff1` found the same red/green tack calculation,
reference lifecycle and rendering inputs. Phase 2 exposes the raw HDG sample
for Start alongside the existing filtered heading. The tactical dots still
receive filtered HDG independently of the GPS course. The bottom scale at
`9d76ff1` already displays Wvmg relative to W0, following `5419b1a`. A fixed
Wvmg produces a fixed marker under that baseline. The continuous HDG-based
marker was present immediately before `5419b1a`. D12 documentation follows
the specified baseline and describes the tactical dots separately.

The adaptive Start candidate ran in a separate native simulator app using
the real app shell and synthetic sensor injection. The five races used
approximately 14–14.6 m captured lines, a 2 m bow offset, missing native
COG, correlated position perturbations and 0.8–1.2 s GPS cadence. Each
completed the countdown, sailed, and saved an export. The table counts
actual displayed prestart TTL values. Errors compare the displayed TTL
with the independently calculated straight crossing time on the synthetic
track. Recovery is measured from the late turn onto the line.

| Speed | Reported horizontal accuracy | Displayed prestart TTL | Late-turn recovery | Max displayed TTL error |
| --- | --- | ---: | ---: | ---: |
| 1.5 kn | 3 m | 11 | 4.0 s | 0.8 s |
| 2 kn | 5 m | 6 | 4.8 s | 1.8 s |
| 3 kn | 6 m | 8 | 4.0 s | 1.6 s |
| 6 kn | 8 m | 11 | 3.0 s | 0.8 s |
| 1 kn | 8 m | 0 | No qualifying prediction | — |

The five native sequences had zero displayed VMG/SOG bound violations.
Each had 242/246 Sailing SOG readings. The four missing readings in
each sequence followed the deliberate GPS gap. The maximum continuous
dropout was about four seconds and the maximum rendered SOG error was
0.2 kn while a value was available.
Established green cues remained lit throughout the seven-sample GPS outage
in the 2 and 3 kn cases, while the D12 marker stayed fixed. The native
simulator also rendered red cues. The full requested tack-by-tack
threshold matrix and 1504 replay remain open. The adaptive candidate was integrated following the 1504 replay.

The current draft production code passed 639 Vitest tests, the nine-scenario
sailing simulation, production build and the rendered wind regression.
Xcode built and launched the regular app on the isolated simulator. The
signed Debug build of the current draft passed signature verification
without installation. The isolated candidate also passed all 27 existing Start motion and live
geometry unit tests. Physical retest readiness depends on the final regression and device checks.

### 1504 physical export replay

The supplied recording contains 107 chronological fixes, including 60 before
the gun, and a 13.8 m finite start segment. Native COG is absent in all 60
prestart fixes. Native speed, filtered speed and position accuracy appear in
104/107 total fixes. Native speed/course uncertainty and continuous HDG are
absent. Replay assumed zero bow offset and unknown endpoint quality.

The previous Start estimator yielded no TTL among 60 prestart fixes. It
classified 57 as missing course and three as missing speed. The adaptive
estimator yielded ten approximate crossing predictions, 20 forward
projections outside the finite segment, 27 missing course and three missing
speed. Both estimators returned SOG on 104/107 fixes. These are replayed
estimator results, not a reconstruction of what appeared on the original
screen. The ten predictions use supported position movement; their physical
accuracy and the impact of a positive bow offset cannot be established from
the recording without simultaneous HDG.

The native synthetic scenarios above tested the same candidate with a 2 m
bow offset and reported 3–8 m position accuracy. Their late-turn recovery
was 3–4.8 s. The 1 kn, 8 m case did not establish a reliable crossing.

After integration, 641 Vitest tests, the production build, all nine sailing
simulation scenarios and the complete rendered instrument suite passed.
Xcode built and launched the integrated app on the isolated simulator.
The iPhone 15 Debug artifact built and its code signature passed verification
without installation. The existing synthetic native race results above used
the same estimator implementation. The full tack-by-tack tactical indicator
matrix remains a separate verification limitation.

### Sailing speed presentation filter

A three-second exponential presentation filter uses the elapsed time between
accepted scalar speed observations. The state remains active across tab
navigation. An accepted stop is immediate and a new observation after the
existing speed freshness window starts a new presentation. Sailing VMG uses
the same presented SOG while its existing availability checks remain in force.

A local replay of the 1442 recording used its 116 recorded fused-speed
samples as observations. For 79 adjacent pairs separated by at most four
seconds, mean absolute successive speed change fell from 0.1524 kn to
0.0620 kn. This is a replay of recorded values, not a reconstruction of
missing sensor uncertainty or on-water instrument behavior. No recording
or location data is included in this repository.

The native iPhone 18 Pro simulator exercised synthetic speed and heading
observations through the app shell. Acceleration showed 4.3 kn on the first
accepted change from 3.9 kn toward 5.8 kn; after a tab change the value
continued to 5.5 kn. A subsequent accepted deceleration showed 5.4 kn and
an accepted stop immediately showed 0.0 kn. Displayed VMG stayed within
displayed SOG in the measured acceleration and deceleration cases. The full
tactical matrix passed 1,412 checks, including GPS gaps, both tacks, D12,
and positive two-metre bow compensation. The native tests inject synthetic
sensor observations and do not establish physical sensor or on-water behavior.

### Ordinary iOS Release verification — 2026-12-20

The integrated candidate passed 644 Vitest tests, the production web build,
all nine sailing simulations, rendered Start, wind, GPS, lifecycle, recovery
and instrument checks, and five pinned upload compatibility tests. Xcode
built the ordinary App scheme in Release configuration and launched it on an
isolated iPhone 18 Pro / iOS 27.3 simulator. Capacitor sync generated its normal
local Package.swift during the build; that generated change is not committed.

A separate copy of the Release simulator app ran a production-mode JavaScript
harness with synthetic GPS, HDG and wind inputs. The harness verified
`PROD=true`, `DEV=false`, and native platform `ios`. All 1,413 assertions
passed, including a W0 of 180° initializing Wvmg at 180°, an accepted tack
reference moving Wvmg and D12 to +5°, a subsequent port reference at −3°,
both tack cues and thresholds, GPS gaps, and zero/positive-offset TTL/BURN.
This demonstrates activation in the ordinary iOS production path. The sensor
inputs were synthetic, and physical and on-water behavior remains subject to
the limitations accepted by the owner.


### Race instrument and telemetry follow-up — 2026-12-22

The supplied export contains 154 total samples and 94 after the gun. Aggregate
replay used the exported positions, native/fused speed and timestamps locally.
The post-gun time-weighted recorded SOG was 2.785 kn, compared with 3.340 kn
based on summed GPS chords over the observed 391 seconds. The 0.555 kn
difference persists after weighting by time. Native speed was on alternate
sides of 2.8 kn in 74 of 93 neighboring pairs. Mean absolute change across
those pairs was 1.040 kn for native speed, 0.762 kn for fused speed and
0.611 kn after replay through the three-second Sailing filter at the
recorded cadence. The raw live fix stream and a calibrated speed reference
were unavailable. Summed chords are sensitive to path curvature, position
noise and decimation.

The ordinary Capacitor GPS source exposes horizontal accuracy but does not
forward Core Location speed or course accuracy. The native-speed preference
in the estimator therefore cannot use its steady-position uncertainty
comparison for moderate disagreements in ordinary builds. The stronger
repeated displacement evidence gate remains active. Synthetic tests reproduce
the distinction between oscillation damping and unresolved systematic bias.
The evidence supports fixing the live Wvmg projection to use the filtered
displayed SOG. It leaves source weighting and uncertainty thresholds open
pending matched higher-cadence observations with native quality evidence.

Each of the 19 missing post-gun VMG samples has SOG and native COG but lacks
fused COG and position-supported course. Nine coincide with at least a 20°
change from the preceding archived native COG. A fresh GPS direction requires
enough post-maneuver displacement relative to horizontal accuracy; a 20°
change in filtered HDG can restart that directional history without clearing
scalar speed. The export contains no HDG, source uncertainty for speed/course,
or full-rate direction history, so it cannot identify individual heading
resets or establish their correctness. Feeding the saved fixes alone through
the current estimator withheld 74 outputs including those 19, demonstrating
that the sparse recording cannot reconstruct live recovery. All saved VMG
values satisfied the recorded speed bound.

The 2.31 m line is shorter than the position uncertainty near the gun
(about 4.9 m in the latest pre-gun fix). At the archived cadence the zero-offset
live replay reported no supported finite approach projection. The existing
post-race track intersection estimates a crossing 59.5 seconds before the gun,
with 11 m reported uncertainty. A physical crossing remains unverified.
Live TTL/BURN now marks a finite nominal projection approximate when the
horizontal error could move the path past an endpoint. Synthetic 2.31 m and
80 m segments exercise this uncertainty, bow compensation, signed BURN,
missed endpoints and recovery after a maneuver.

Recomputed post-gun summary is 396 seconds, 672 m, 2.785 kn average and 94
samples. The export's previous summary used 761 m, 2.445 kn and all 154
samples with the same post-gun duration. The legacy CSV clock fell from
59.773 to 0.5 at the gun. The appended recording-relative and signed
gun-relative columns preserve consistent clocks independently of the legacy
column.

Only aggregate evidence is retained here. Physical-device tests for HDG
validity, same-tack inference, GPS speed accuracy and start predictions remain
open. Recorded wind VMG retains the saved course reference. Durable wind
lineage and parity remain subject to G1/G3 and contract review.

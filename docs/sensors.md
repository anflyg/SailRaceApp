# Sensor Strategy (iPhone Mast Mount)

## Mounting Assumption

TackWise Race assumes the iPhone is mounted vertically on the mast:

- phone top edge points upward
- phone back side points toward bow
- phone screen points toward stern

The mast can rake aft, bend, and move with boat roll. This means simple compass
heading APIs or raw magnetometer vectors are not robust enough for wind capture.

## Strategy by Use Case

### Approved foundational motion inputs

Position, scalar speed over ground (SOG), course over ground (COG) and
true-north heading (HDG) are separate estimates. Each has its own quality and
freshness assessment. Position quality does not automatically qualify SOG or
COG; a course change or an HDG-detected maneuver may invalidate course
direction evidence, but must never reset or invalidate scalar SOG. HDG remains
available and independently assessed even when SOG or COG is unavailable.
Steady SOG has a product accuracy target of ±0.3 kn. This is a target for
observed performance, not a hard rejection threshold for individual native
samples.

VMG, wind indicators and Start TTL/BURN consume these inputs. Each consumer
applies its own quality and freshness policy; one consumer's invalidation does
not redefine the foundational estimates or another consumer's policy.

### Current instrument implementation

- FART uses a light, elapsed-time filter over native Core Location scalar SOG.
  Reported speed uncertainty accompanies the observation. SOG may briefly use
  a supported position-speed estimate or retain the last accepted observation
  for up to four seconds from its original timestamp.
- RIKTNING uses fresh filtered Core Motion HDG, including at rest and in the
  existing wind-relative mode. Red and green indicators use existing HDG and
  tack references. The bottom scale retains the existing W0/Wvmg semantics.
- Sailing VMG projects the displayed SOG along a fresh, position-supported COG
  onto the applicable wind reference. Direction and speed can be available
  separately. A gap or a maneuver can clear directional evidence without
  clearing SOG. Reliable steady VMG from 1.5 kn is required when the evidence
  supports it. Availability at 1 kn remains an aspiration.
- Start has its own responsive [TTL/BURN policy](architecture/start-motion-estimation.md).
  Its live position limit is 8 m. A displayed crossing above 5 m is approximate.
  A/B capture keeps its existing quality and bow compensation rules.
- GPS course describes the track over ground and can differ from HDG with
  leeway or current. HDG detects maneuver boundaries and provides bow
  orientation. COG always comes from GPS.

Controlled synthetic observations test timing, accuracy and availability.
Physical verification of the steady ±0.3 kn target and on-water crossing
quality remains open.

### Wind direction capture (low speed / mark setup)

- Do not rely on GPS course.
- GPS course is not used for wind setting.
- Step 3 Core Motion wind capture is implemented for iOS through a small
  Capacitor-native `WindHeading` plugin.
- Use fused device orientation from iOS Core Motion.
- Compute heading from the phone back-facing vector projected to the horizontal plane.
- The back-facing vector maps to boat bow heading by mount design.
- The app collects for a fixed 4 seconds, with sequential bridge polling every
  25 ms targeting the existing 30 Hz Core Motion stream. Actual accepted counts
  depend on device timing. At least 12 unique valid samples must span at least
  2.5 seconds, with no gap over 0.75 seconds between accepted samples. All
  accepted samples contribute to mean and spread. Motion timestamps are checked against system uptime
  (at most 1 second old, never before measurement start or in the future).
- The shared Core Motion stream is prepared for Setup, Course and Sailing while the app is active, and across tabs during an active race. It is stopped when these views no longer need it or the app backgrounds, and resumed on return. A wind capture reuses the stream and does not restart sensor fusion. Roll and pitch share the same manager.
- Core Motion `xTrueNorthZVertical` is required for wind; magnetic or arbitrary frames cannot approve wind. True north requires available location services and a magnetometer. The mounted phone's back (-Z) points toward the bow. Its horizontal projection uses the existing row-based matrix calculation, with north X and west Y; heading is clockwise from north. Assuming the attitude matrix maps reference-frame vectors to device-frame vectors, the transpose maps device -Z to (-m31, -m32, -m33) in the reference frame. Deterministic tests cover this conditional mathematics; the actual Core Motion matrix convention and physical headings still require device verification before merge or release. A near-vertical back vector is invalid.
- Every capture uses fresh, unique motion samples from its own four-second period, circular mean and circular spread. A spread above 10° is unstable. `CLHeading.headingAccuracy` is not a direct error estimate of the fused back vector and is not an acceptance requirement. Low spread indicates stability, not absolute geographic accuracy.
- Successful captures persist `qualityModel: core-motion-v1` in local race metadata and local exports. Older unmarked wind measurements are not guaranteed compatible and require remeasurement for new wind VMG. Other race data and GPS tracks remain intact. The marker replaces process-local proof, including for covered captures with fewer than 30 samples. After the gun, the race wind snapshot remains locked.
- The same wind gate serves Course, Sailing, recording and wind-shift instruments. Fresh reliable GPS course and speed remain separate prerequisites for VMG. A failed remeasurement retains the previous wind and tells the sailor.
- Physical validation before release: mount the phone as described above; orient boat/phone toward wind, measure repeatedly at known geographic north, east, south and west and with representative roll/pitch, compare with an independently corrected true-north reference, test unstable motion, background/foreground and tab changes, then verify VMG on water. Record only non-identifying observations; do not log raw GPS or race data.

Reason: low-speed GPS course is noisy; mast rake, bend, and roll require tilt-aware fused attitude.

Browser/dev fallback is separated from the iOS path:

- In a non-native browser build the wind measurement service returns a mock
  averaged heading so UI work can continue.
- On native iOS, if the Core Motion plugin or north reference is unavailable,
  the app reports failure and does not save a fake wind heading.

### Rullning/Stampning attitude

The iPhone is mounted in portrait with the back side toward the bow and the
screen toward the stern. The app does not use raw `CMAttitude.roll` and
`CMAttitude.pitch` directly for display. Instead it maps Core Motion's
gravity vector to the mounted boat axes:

- device right edge / +X = starboard
- device back side / -Z = bow
- R/rullning is positive when the starboard side rises
- S/stampning is positive when the bow rises

Yaw/heading is rotation around the vertical axis and is not used as an R/S
source. Because R/S is computed from the gravity vector's projection onto the
starboard and bow axes, yawing the phone around its vertical axis should not
materially change R/S after calibration.

Setup stores the current R/S as a runtime zero point. Segling then shows values
relative to that calibration. The calibration is not persisted across app
restart/reload.

## Implementation Boundary

Current TypeScript code defines:

- sensor reading interfaces (`src/services/sensors/sensorTypes.ts`)
- live GPS hook (`src/hooks/useLiveGps.ts`), enabled while Setup, Bana, Start or Segling is active
- wind heading hook (`src/hooks/useWindHeadingMeasurement.ts`)
- wind heading service boundary (`src/services/sensors/windHeadingService.ts`)
- heading math helpers (`src/domain/angles.ts`)
- mock service (`src/services/sensors/mockSensorService.ts`)
- iOS `WindHeadingPlugin` registered from `AppDelegate.swift`
- device attitude hook (`src/hooks/useDeviceAttitude.ts`) for runtime R/S calibration
- filtered GPS hook (`src/hooks/useFilteredGps.ts`) for calmer speed/course values
- start line geometry helpers (`src/domain/startLine.ts`) for TTL/BURN

Core Motion `CMDeviceMotion` itself does not require an extra Info.plist usage
description for this implementation. Location permission remains separate and is
used for GPS.

### Wind metadata during recording

Before the start gun, the current course and its matching wind measurement are saved with the active race; clearing the wind removes its measurement. Recovery restores the saved reference only after explicit continuation. After the gun the race reference remains fixed: recorded wind VMG requires a matching good true-north measurement and fresh reliable GPS. Screen and recorded VMG are separately validated. The `good` quality threshold is preliminary and does not guarantee angular accuracy; physical-device validation remains necessary.

### Continuous tactical HDG

The existing true-north Core Motion stream supplies the same back-vector projection used by wind capture. A three-second circular average reduces wave oscillation. Samples older than one second at the native bridge are rejected; the display and tactical engine expire after 1.5 seconds, without GPS fallback. Invalid, unavailable, backgrounded or non-true-north readings clear the current heading. The reader never starts, stops or reconfigures the stream or the four-second capture. The filter and individual motion readings remain transient. At each due native race sample, the logger may store the existing optional `headingDegrees` when filtered HDG is fresh and temporally close to the GPS sample. The existing cadence, raw-v1 optional field and user-initiated export/sync paths apply. The logger omits the angle on a validity or freshness failure. Known-heading, roll/pitch, wave, tack, sensor interruption and simultaneous wind-capture tests on a physical mounted iPhone remain required before release.

#The independent live Wvmg tracker uses D2's same-tack confirmation, settling and circular mean, with a 5° minimum change and 3° maximum sample range. Runtime support requires eligible GPS VMG motion at 1.5 kn or more, upwind HDG/COG in the established tack sector and a heading-evidence gap no greater than 2.5 seconds. The acceptance waits for a compatible GPS fix for simultaneous live VMG and D12 publication. Wtactical continues to use its original heading-only policy.

## Physical iPhone HDG acceptance — 2026-11-15

**Context:** Manual smoke test on a physical iPhone, reported by the product owner as TackWise Race Xcode Cloud/TestFlight **Build 83**. The installed build's exact source commit was not independently verified from the exported race log, and continuous HDG samples are intentionally absent from that export. This record captures qualitative observations, not raw GPS tracks or race telemetry.

- **Heading without movement — accepted:** With the phone stationary, rotating it changed the large `RIKTNING` value. This supports speed-independent HDG operation, but does not by itself prove absolute true-north accuracy.
- **Steady-state heading — accepted:** The displayed direction remained stable when the phone was held still, without objectionable jitter.
- **Response time — accepted:** Following a change of orientation, the display settled in approximately **3 seconds**. The product owner accepted this balance of responsiveness and stability; **retain the existing 3-second circular averaging window** unless later sailing tests provide contrary evidence.
- **Manual handling/tilt — preliminarily accepted:** No unexpected instability was reported during the qualitative phone-handling test. This is not a calibrated mast heel/pitch or wave-motion test.

**Scope of approval:** The product owner approved the **basic HDG compass behavior** observed in Build 83. This is *not* approval of absolute geographic accuracy, the complete tactical wind-shift instruments, the native lifecycle, or a production release.

**Still required before release:** Compare HDG with an independent corrected true-north compass at known headings; verify the prescribed mast mounting with representative roll, pitch and waves; validate tack/reference establishment, lift/header cues and the ±30° wind-shift scale under sail; check sensor loss and background/foreground transitions; and test concurrent four-second wind capture. The separately pending real Xcode simulator Build and Run also remains open. Do not mark those checks as passed based on this smoke test.


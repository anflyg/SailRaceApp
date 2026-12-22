# ADR-008: Core Motion wind reference

Status: accepted; physical validation pending.

The former CLHeading accuracy requirement rejected valid Core Motion samples and does not directly characterize the fused back vector. Use a shared foreground CMDeviceMotion stream and xTrueNorthZVertical, with a four-second capture, fresh unique samples, coverage and spread checks as documented in [sensors](../../sensors.md). Stability does not guarantee absolute directional accuracy. GPS is independently validated for VMG.

## Approved independent motion-input architecture

Position, SOG, COG and HDG are independently estimated foundational inputs,
each with separate quality and freshness. Course changes and HDG maneuver
detection may invalidate directional evidence, never scalar SOG. HDG has no
SOG/COG prerequisite. VMG, wind indicators and TTL/BURN are consumers with
their own gates; consumer-specific rejection must not mutate the underlying
input estimates. The steady SOG accuracy target is ±0.3 kn and is not a hard
native-sample rejection threshold. Start TTL/BURN may use horizontal accuracy
through 8 m, with `≈` indication above 5 m. Existing mark-capture rules remain
unchanged. Wind-reference semantics, recording/export contracts and privacy
constraints remain unchanged.

## Implementation and verification status

Chronological GPS ingestion updates a scalar speed filter and directional
position history separately. The scalar estimate carries its own observation
timestamp and uncertainty. HDG continues to use the existing Core Motion
filter with its own validity and expiry. Sailing applies a stability policy to
VMG. Start uses current accepted native speed and a responsive course policy,
and accepts live position through 8 m with approximate TTL/BURN above 5 m.
Physical verification of steady speed accuracy and start prediction quality
remains open. Evidence is tracked in the
[Phase 2 verification record](../../evidence/race-performance-phase2/README.md).

Persist `qualityModel: core-motion-v1` with new local wind metadata and local race export. Unmarked historical wind references may require remeasurement; other race data remains intact. No migration or parallel legacy quality model is provided. Races retain their locked post-gun wind snapshot. The existing cloud upload format is unchanged.

Security and privacy: motion and race data are processed locally, with no new cloud storage, telemetry, logs or dependencies. GPS, location and race telemetry remain personal data under existing GDPR controls. This change adds no new data category or retention policy. CRA evidence consists of automated tests and the documented physical-device validation still required before release; simulator validation remains separate. `systemUptime` remains declared in the privacy manifest.

## Tactical heading extension

The existing foreground stream also supplies continuously filtered true-north back-vector HDG for RIKTNING, tack references, lift/header cues and wind-shift estimates. GPS speed does not gate HDG; invalid or stale samples are unavailable rather than substituted with COG. GPS supplies speed, over-ground VMG, start geometry, BURN and distance. The transient ground-motion estimator can use recent HDG changes as a maneuver boundary to restart its GPS direction history without resetting SOG. HDG does not supply or qualify the COG value. See the [GPS motion validation](../../deterministic-gps-vmg-simulation.md). A three-second circular window reduces motion oscillation; native freshness and a 1.5-second display expiry prevent stale use. Continuous reading never starts or reconfigures the stream or capture. During an active race the existing stream remains available across tabs; backgrounding still stops it. Live heading estimates and filter state remain transient. During active recording a fresh filtered angle may be stored in the existing optional race-sample field following the [race-heading privacy review](../../privacy/gdpr-processing-record.md#on-device-race-heading). No new sensor stream or external dependency is required. CRA validation requires the automated tests and pending physical-device tests of heading, waves, sensor loss and concurrent wind capture.

## Start maneuver detection

Start reads validated individual headings from the same foreground Core Motion polling loop for fast maneuver detection. The existing filtered HDG still drives bow compensation, compass display and wind instruments. The [start motion design](../start-motion-estimation.md) defines the GPS selection and crossing-quality rules. These intermediates are local and transient.

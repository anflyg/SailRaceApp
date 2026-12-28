# Start motion estimation

Start and Sailing consume the same chronologically ingested GPS fixes. Start maintains up to 18 seconds of position history for TTL/BURN and selects the shortest supported baseline. Sailing continues to use the existing stability estimator for VMG and recording. The Start estimate and the additional heading observation are transient, use existing foreground sensors, and add no recording or export fields, logs, network requests or retention.

## Approved architecture, current implementation and open verification

**Approved requirements.** Position, scalar SOG, COG and HDG are independently
estimated and independently assessed for quality and freshness. Maneuvers and
course changes may invalidate directional evidence but never scalar SOG. HDG
does not depend on SOG/COG. VMG, wind indicators and TTL/BURN apply consumer-
specific quality policies. Steady SOG accuracy target is ±0.3 kn, not a hard
native sample rejection limit. Live TTL/BURN may use horizontal accuracy up to
8 m and must indicate estimates as approximate above 5 m. Existing start-mark
capture rules do not change.

**Current implementation.** Chronological Core Location fixes supply position,
native scalar speed and native direction. The shared scalar filter is independent
of both course estimators and HDG, and retains the actual observation timestamp.
Start can use current accepted native speed without the display filter lag. Its
short and adaptive position histories and current native COG determine direction quality.
The live position ceiling is 8 m. Crossings above 5 m are approximate.
Mark capture, wind references, recording and privacy retain their existing rules.

**Pending verification.** Demonstrate the ±0.3 kn steady SOG target against
appropriate independent reference data; exercise independent SOG/COG/HDG loss
and recovery; verify TTL/BURN quality indication and crossing behavior across
5–8 m horizontal accuracy on device and in rendered regressions; and retain
the existing physical/on-water checks. Synthetic test success alone does not
establish physical accuracy.

## Evidence selection

- Use a position up to five seconds old, with finite horizontal accuracy at
  or below 8 m. TTL requires at least 1 kn. An implausible jump or repeated
  stationary coordinates suppress projection. A gap beyond five seconds starts
  a new position history.
- Prefer current native COG. A reported error up to 35° and speed error within
  the smaller of 65% of SOG and 1.3 kn can support an immediate prediction.
  Larger errors up to 45° can support an approximate prediction with short
  positional corroboration. When native uncertainty is omitted, require
  corroboration and mark the prediction approximate. These confidence rules
  apply to Start and do not gate FART.
- Native corroboration and short position candidates use baselines of 0.65–3 s. When these are insufficient, Start fits progressively longer time-based position windows up to 18 s, rejects inconsistent recent direction or displacement, and labels the result approximate. Independent velocity requires displacement at least 1.45 times the larger endpoint accuracy, with a positive lower speed bound. Weaker displacement may corroborate native motion. Fresh GPS fixes never refresh an older estimate's timestamp.
- Two recent validated individual HDG observations at least 18° from the heading reference detect a maneuver between GPS fixes. A native COG jump of 30° also clears prior position-derived direction evidence. A contradictory positional segment can suppress a native COG spike. These boundaries invalidate directional evidence only; scalar SOG remains independently available and is not reset. After an HDG boundary, a frozen pre-turn COG remains withheld until new direction evidence arrives. Either source may produce a usable estimate on the next fix. There is no settling timer. HDG detects the boundary and supplies existing bow compensation.

## Crossing and quality

Project current motion from the GPS position at zero offset or from the bow at a positive offset. Positive offsets keep the fresh, filtered true-north HDG requirement. Use the saved finite A/B segment and the forward ray. A missing intersection is outside line. Preserve BURN as countdown minus the rounded TTL.

Show the existing approximate status when horizontal accuracy exceeds 5 m, the selected vector has material uncertainty, a recent turn still lacks independent position support, position uncertainty exceeds about two seconds of travel, the line is poor, the fix is over two seconds old, or the finite crossing is sensitive to speed and course uncertainty. The projection checks the same finite segment at the lower speed bound and both course bounds. Withhold a crossing when the central vector or position is unsupported. Thresholds are engineering criteria for deciding whether to show an estimate and do not represent a calibrated confidence interval.

## Advisory presentation (owner-approved)

Start shows TTL, BURN and their associated statuses only when the locally saved
Settings > Sailing instruments switch is enabled and the countdown is running.
The switch defaults off for new and existing installations without a saved
choice. Every activation requires the localized advisory confirmation. Approximate
crossings retain the status below the values, without a `≈` prefix. The switch
controls presentation only. The countdown, GPS accuracy, recording and all
motion, crossing and quality rules continue to apply.

## Verification

Run `node scripts/check-start-motion-ui.mjs` to exercise shared GPS ingestion, live maneuver invalidation, late tacks, acceleration and expiry in the rendered Start view. It uses synthetic positions and explicitly exercises qualified native, unknown-quality native, frozen COG and short-position evidence. The target is a useful estimate within 1–3 seconds after the maneuver when the sensors support it. Device sensor cadence and on-water error remain distinct from the deterministic results.

## Sailing speed presentation

Sailing maintains a transient exponential speed presentation with a three-second time constant based on elapsed time between accepted scalar speed observations. An accepted zero is immediate, and an observation after the existing speed freshness window starts a new presentation. The state lives above tab views. Live VMG uses the same displayed speed while retaining its existing course and wind eligibility gates. GPS estimation, Start calculations, recording and export use their existing inputs.

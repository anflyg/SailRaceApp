# Start motion estimation

Start and Sailing consume the same chronologically ingested GPS fixes. Start maintains up to three seconds of position history for TTL/BURN. Sailing continues to use the existing stability estimator for VMG and recording. The Start estimate and the additional heading observation are transient, use existing foreground sensors, and add no recording or export fields, logs, network requests or retention.

## Approved architecture, current implementation and open verification

**Approved requirements:** Position, scalar SOG, COG and HDG are independently
estimated and independently assessed for quality and freshness. Maneuvers and
course changes may invalidate directional evidence but never scalar SOG. HDG
does not depend on SOG/COG. VMG, wind indicators and TTL/BURN apply consumer-
specific quality policies. Steady SOG accuracy target is ±0.3 kn, not a hard
native sample rejection limit. Live TTL/BURN may use horizontal accuracy up to
8 m and must indicate estimates as approximate above 5 m. Existing start-mark
capture rules do not change.

**Current implementation:** Start has a separate responsive motion estimate,
independent of Sailing's VMG stability gate. The live Start position gate in
the current code is 5 m. The 8 m live threshold and approximate indication
above 5 m are approved requirements but are not yet implemented. Mark capture
continues to use its existing rules. Wind-reference semantics, recording and
export contracts, and privacy behavior are unchanged.

**Pending verification:** Demonstrate the ±0.3 kn steady SOG target against
appropriate independent reference data; exercise independent SOG/COG/HDG loss
and recovery; verify TTL/BURN quality indication and crossing behavior across
5–8 m horizontal accuracy on device and in rendered regressions; and retain
the existing physical/on-water checks. Synthetic test success alone does not
establish physical accuracy.

## Evidence selection

- **Current implementation:** the position fix must be at most five seconds old and report horizontal accuracy of 5 m or better. **Approved target:** live TTL/BURN may accept up to 8 m, marking values approximate above 5 m; this extension is pending. TTL requires at least 1 kn. An implausible position jump or repeated stationary coordinates suppresses current projection. A gap beyond five seconds starts a new position history.
- Prefer the current native speed and course when their reported uncertainties are usable and credible short-position evidence agrees. The speed uncertainty limit is the smaller of 65% of reported SOG and 1.3 kn. Reported COG uncertainty must be at most 35°. On GPS sources that omit native uncertainties, current native motion requires short position corroboration and is approximate. Very uncertain reported native motion can yield to independently supported short position displacement.
- Short position candidates use baselines of 0.65–3 s. Independent velocity requires displacement at least 1.45 times the larger endpoint accuracy, with a positive lower speed bound. Weaker displacement may corroborate native motion. Fresh GPS fixes never refresh an older estimate's timestamp.
- Two recent validated individual HDG observations at least 18° from the heading reference detect a maneuver between GPS fixes. A native COG jump of 30° also clears prior position-derived direction evidence. A contradictory positional segment can suppress a native COG spike. These boundaries invalidate directional evidence only; scalar SOG remains independently available and is not reset. After an HDG boundary, a frozen pre-turn COG remains withheld until new direction evidence arrives. Either source may produce a usable estimate on the next fix. There is no settling timer. HDG detects the boundary and supplies existing bow compensation.

## Crossing and quality

Project current motion from the GPS position at zero offset or from the bow at a positive offset. Positive offsets keep the fresh, filtered true-north HDG requirement. Use the saved finite A/B segment and the forward ray. A missing intersection is outside line. Preserve BURN as countdown minus the rounded TTL.

Mark both values with `≈` when the selected vector has material uncertainty, a recent turn still lacks independent position support, position uncertainty exceeds about two seconds of travel, the line is poor, the fix is over two seconds old, or the finite crossing is sensitive to speed and course uncertainty. The projection checks the same finite segment at the lower speed bound and both course bounds. Withhold a crossing when the central vector or position is unsupported. Thresholds are engineering criteria for deciding whether to show an estimate and do not represent a calibrated confidence interval.

## Verification

Run `node scripts/check-start-motion-ui.mjs` to exercise shared GPS ingestion, live maneuver invalidation, late tacks, acceleration and expiry in the rendered Start view. It uses synthetic positions and explicitly exercises qualified native, unknown-quality native, frozen COG and short-position evidence. The target is a useful estimate within 1–3 seconds after the maneuver when the sensors support it. Device sensor cadence and on-water error remain distinct from the deterministic results.

# Deterministic GPS and VMG simulation

Run `node scripts/check-deterministic-gps-vmg.mjs` from the web app worktree. The Playwright harness uses the existing sailing simulator, actual GPS watch ingestion, GPS presentation and the rendered Sailing dashboard. Only synthetic fixes are supplied. It checks the numeric text in both SOG and VMG, including positive and negative VMG. It also checks chronological processing when React receives a batch, and verifies Setup’s bow guidance and wind section at a 320 px viewport.

Each sailing scenario runs for 85 seconds. Steady availability uses the 61 samples after second 24. Synthetic positions report 3 m horizontal accuracy. The native fields report speed accuracy of 1.18 m/s and course accuracy of 42°, matching the reported low-speed uncertainty from the device investigation. Separate fixtures cover stronger native quality. The correlated-noise run uses bounded sinusoidal offsets. This is a deterministic stress case, not an estimate of on-water GPS performance.

| Speed | Clean positive | Clean negative | Native COG missing | Correlated position noise | Tack / gybe recovery | Gradual turn recovery |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 kn | 61/61 | 61/61 | 61/61 | 58/61 | 19 s / 19 s | 16 s |
| 1.5 kn | 61/61 | 61/61 | 61/61 | 61/61 | 13 s / 13 s | 10 s |
| 2.6 kn | 61/61 | 61/61 | 61/61 | 61/61 | 8 s / 8 s | 5 s |
| 5 kn | 61/61 | 61/61 | 61/61 | 61/61 | 4 s / 4 s | 1 s |

Recovery is the first available VMG at or after the simulated maneuver end with COG within 15° of ground truth. The harness also exercises acceleration from a stop, deceleration back to zero, a GPS gap and frozen native speed. Stationary cases returned zero VMG readings. Every available rendered VMG magnitude stayed within the rendered SOG. Under the tested 1 kn noise pattern the estimator withheld three readings.

The full-race simulator verifies countdown, TTL/BURN, gun, VMG and finish using synthetic input. `scripts/check-live-instrument-availability.mjs` and `scripts/check-race-vmg-lifecycle.mjs` cover the two VMG paths, W0/Wvmg changes, account invalidation, tab continuity, clock expiry and current-input rejection. The position fit and diagnostic rejection cases also run in Vitest.

# Full-race iOS simulation

From this worktree on a Mac with Xcode, Node dependencies installed and an available iPhone 17 Pro simulator, run:

```sh
npm run ios:simulate-race
```

The command builds a dedicated synthetic web entry and a disposable copy of the iOS project. It installs `com.anflyg.tackwise.race-simulation` on the simulator; it does not install over TackWise. The copied project excludes the Watch target and uses unsigned simulator-only Debug build settings. The existing native test asset guard prevents release/archive of the synthetic web bundle. The worktree's native project is not synchronized or modified.

The simulation starts automatically. It uses a 60-second countdown, synthetic start line and wind, two upwind tacks, a windward turn, one downwind gybe, a leeward turn and a finish at 570 seconds. The deterministic track uses an artificial origin at 0°/0°; position, speed and heading are synthetic. The ordinary GPS filter, timer/TTL, wind and race VMG gates run on these samples. Race lifecycle state is memory-only; the simulation entry does not initialize race storage, recording or cloud sync. Its content security policy blocks network connections and its build omits account configuration.

Keep the simulation in the foreground while it runs. The runner captures five screenshots over approximately ten minutes and places them with a small run manifest under the ignored `simulation-results/` directory. They are evidence for inspection, not an automated native pass/fail result. If the simulator is switched to another app, screenshots could show that app; delete any inappropriate capture before sharing. Swift package dependencies may need network access during the host build; the running synthetic app makes no cloud requests.

The focused browser check uses a local server and a simulated clock: `node scripts/check-full-race.mjs`. It verifies automatic countdown, TTL/BURN, gun, VMG, completion, local-storage isolation and absence of external requests. `src/simulation/fullRace.test.ts` checks the deterministic geometry, maneuvers and VMG lifecycle. Actual Xcode simulator build and visual operation remain separate native verification.

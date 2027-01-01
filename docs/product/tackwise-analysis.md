# TackWise Analysis

## Role

TackWise Analysis is the web-based post-race analysis environment. Its purpose is to help a sailor understand what happened, where performance was gained or lost and what can be improved.

The initial intended endpoint is `analysis.tackwise.se`.

## Synchronization

After a race, TackWise Race can synchronize recorded data when Internet access is available. A cloud outage must never prevent local race recording.

## Analysis scope

The analysis platform may progressively provide:
- race track visualization,
- replay with pause and variable speed,
- speed and VMG over time,
- heading/course visualization,
- tack and gybe detection,
- manoeuvre loss,
- speed before/during/after manoeuvres,
- port versus starboard performance,
- leg detection,
- upwind/downwind analysis,
- layline and mark-approach analysis,
- start analysis,
- comparison of sailed and theoretical/optimal paths,
- race-to-race comparison and long-term development.

Analysis algorithms should evolve independently of the raw recording format so older races can benefit from improved algorithms.

## Desktop analysis experience (approved 2026-11-15)

**Map-first design.** The sailing track is the primary content of the post-race desktop workspace; metrics and analysis support it rather than displacing it.

- The desktop layout provides a race library, a large central track/map, and an analysis column. The library and analysis column are independently collapsible; a maximize/restore action expands the track without resetting replay position. On narrower screens, the layout reflows rather than shrinking text and controls to unreadable sizes. Target desktop layouts include 1920×1080 and 1440×900; visual verification at each resolution is a release check, not an assumed fact.
- Place a compact, readable race summary above the track, and prominent play/pause, seek and playback-speed controls immediately below. Use the approved TackWise logo, colors and accessible high-contrast variants, with legible labels, controls and chart axes.
- When an authorized detail result is available, the boat position, progress along the track, current boat speed, current VMG and both charts use the **same replay time**. Both charts show a clearly moving time cursor and current sample value. Draw elapsed portions prominently and future portions more subtly, without inventing values across missing samples or data gaps. Playback, pause and seeking must remain synchronized.
- Distinguish the full route, replayed route, boat marker and start/crossing/course annotations visually. Mark course geometry as unavailable when it is absent; do not substitute synthetic course data into an authenticated user's race.
- Present leg names, durations, and start/end clock times in a readable form with an explicit time zone. Keep synthetic/demo data visibly separate from private, authenticated race data, including loading, unavailable and error states.
- This is an **interface decision only**. It does not authorize any new cloud access, change API/data contracts, enable private detail endpoints, alter authentication, or relax the existing security, CRA and GDPR requirements.

## Geographic basemap direction (not yet approved for implementation)

A future geographic map should show the GPS track at its correct geographic position and **default to satellite imagery**, with an explicit option to turn the imagery off. Provide safe fallback when imagery is unavailable. Before choosing or integrating an engine or imagery provider, separately review geographic alignment and fit-to-track, access to Swedish coastal imagery, licensing and attribution, costs, dependencies, operational limits, and security/privacy/CRA/GDPR impacts. Requests for map tiles can disclose the displayed area and the user's IP address to a provider; approve the provider, data flows, relevant processing/transfer terms, notices and retention/caching rules first. The current schematic SVG remains in place until that work is approved.

## Commercial access

Free includes offline countdown, speed over ground and deliberate local race recording. Advanced instruments display PRO and suppress their values in speech and accessibility. Free users retain access to their owned race list, data export and deletion. New cloud uploads and advanced private analysis require active Pro access.

Trial grants full Pro access for 30 days after explicit activation, once per account. The server controls expiry. The trial requires no payment method in TackWise and does not renew or convert into a subscription.

Pro is an annual auto-renewable App Store subscription. The owner-approved Swedish introductory launch price is SEK 299 per year, with SEK 399 per year as the regular price (owner confirmation 2027-01-01). The purchase screen uses the current localized StoreKit price. Any future price change or subscriber price preservation is configured separately in App Store Connect.

Authorized beta and TestFlight participants receive full Pro access through the existing server-managed, expiring beta authorization. Beta access does not consume trial eligibility. Trial, App Store and beta access have independent lifecycles.

## Approved planned maneuver analysis — 2026-11-26

[PR #84 D3/D6/D10](race-performance-change-decisions.md) approves post-race tack-angle feedback and wind-history explainability, plus web tack/gybe identification, time/location, observed minimum speed, reduction/recovery and within-race comparison when input quality supports them. Performance-loss definitions, exact metrics/visuals/confidence thresholds and treatment of the current five-second GPS cadence remain open. A speed dip is not verified distance loss. This is product direction only: no higher recording rate, new sensor persistence, contract migration, cloud processing or deployment is authorized. Historical support and strict owner access remain required.

The [technical design](../architecture/race-performance-technical-design.md) and proposed [ADR-012](../architecture/decisions/adr-012-wind-history-and-maneuver-analysis.md) identify the data/version/privacy reviews before implementation in the owning repositories.

## Data principles

- Raw race files are private.
- User authorization is enforced for every user-owned race.
- Users must eventually be able to delete individual races, export their data and delete their account.

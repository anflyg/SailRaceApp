# CRA Cybersecurity Risk Assessment

**Status:** Living technical risk baseline. CRA applicability, conformity route and final legal obligations must be reassessed before commercial release and as implementing guidance evolves.

## Product scope

TackWise includes:
- TackWise Race on iPhone,
- cloud synchronization/backend services that support the product,
- TackWise Analysis web service,
- future TackWise Watch integration where applicable.

Race-critical operation remains offline-first; cloud availability is not required to execute or record a race.

## Initial security objectives

- only the correct user can access a race,
- raw location telemetry is private by default,
- client compromise must not expose server-wide credentials,
- malformed uploads cannot create unbounded processing/cost,
- supported versions can receive security fixes,
- security-relevant dependencies and trust boundaries remain documented,
- material vulnerabilities/incidents can be assessed and handled through a defined process.

## Key risk areas

| Risk | Initial treatment |
| --- | --- |
| Account/session compromise | Sign in with Apple/Supabase; no custom password storage; token hygiene |
| Broken per-user authorization | RLS plus explicit server-side ownership checks |
| GPS/location disclosure | Private R2, opaque keys, no normal-log telemetry |
| Leaked service credentials | Server-side only, never client/source control, rotate on compromise |
| Vulnerable dependencies | Minimize, pin/update, vulnerability review |
| Malicious/oversized race upload | Auth, compressed/expanded/sample limits, bounded gzip/JSON/schema validation, integrity checks |
| Sync/data tampering | Authenticated server-issued cloud UUIDv4 distinct from local race ID, immutable gzip artifact, server-derived R2 key, independently verified SHA-256, idempotent cloud-ID creation and prepare/content/finalize |
| Cross-store partial failure/replay | Accepted-row authority, atomic database acceptance, idempotent retry, private orphan cleanup and reconciliation |
| Analysis duplication, stale completion or destructive cleanup | ADR-004: database race/version uniqueness, owner consistency, guarded leases, finite attempts, authoritative accepted-object protection and retained deletion references; implementation/evidence pending |
| Free-tier/cost abuse | Server-authoritative finalize, locked entitlement, unique race insert plus atomic counter, rate/resource controls |
| Inability to patch | Maintain supported dependencies and release/update process |
| Cloud outage | Offline-first race functionality limits operational impact |
| Entitlement forgery or billing/beta authorization error | Server-authoritative plan/access source, atomic counter, mandatory beta expiry and revocation |
| Analytics compromise/over-collection | Provider deferred; minimized separate non-location events and security/privacy review before use |

## Design mitigations already selected

- Sign in with Apple as the only planned end-user authentication method,
- Supabase UUID as canonical identity,
- opaque user/race IDs,
- private Cloudflare R2 objects,
- Supabase RLS for user-owned relational data,
- separation of raw telemetry and structured metadata,
- service-role credentials restricted to trusted server-side code,
- offline-first race execution,
- versioned raw race format and analysis versions,
- Worker-mediated upload with no client R2 credentials or signed URL in the first flow,
- PostgreSQL-authoritative exactly-once race acceptance,
- incremental security/privacy documentation.

## Security evidence to build incrementally

For material releases maintain evidence for:
- authentication and authorization tests,
- RLS policy tests including cross-user negative tests,
- R2 non-public access checks,
- secret/client-bundle review,
- dependency vulnerability review,
- malformed/oversized upload tests,
- gzip-bomb, expanded-byte, sample/event-count and parser-bound tests,
- duplicate/concurrent/replayed finalize and exact free-counter tests,
- R2-success/database-failure, lost-response, cleanup/reconciliation and token-expiry tests,
- deletion/export behavior,
- incident/vulnerability handling procedure,
- supported-version/update assumptions.

[ADR-004](../architecture/decisions/adr-004-analysis-dispatch-lifecycle-and-cleanup.md) extends this evidence with minimal queue-envelope validation, duplicate/unknown/missed dispatch, stale lease rejection, current-version-only race transitions, finite retry/DLQ recovery, result-write/database uncertainty and cleanup/finalize/late-PUT concurrency tests. Verify Worker-only owner APIs, absence of internal browser fields, safe logs and measured consumer CPU/memory/R2 behavior. [ADR-006](../architecture/decisions/adr-006-cross-store-race-and-account-deletion.md) now records the cross-store deletion design; implementation and a demonstrated deletion drill remain prerequisites for beta and are not satisfied by accepting the ADR.

## CRA reporting readiness

The incident-response process must distinguish ordinary defects from security incidents and vulnerabilities that may trigger regulatory reporting obligations. Current reporting contacts, deadlines and competent reporting channels must be verified against current EU/Swedish guidance whenever an actual reportable event is suspected.

## Reassessment triggers

Reassess this risk assessment before:
- public/live sharing,
- team/coach cross-user access,
- payment/billing integration,
- new public APIs,
- new sensitive/personal-data categories,
- major authentication/storage migration,
- commercial production release,
- substantial product modification affecting established security assumptions.

## M2 mock-backed client evidence

[The M2 client slice](../architecture/m2-iphone-cloud-sync.md) adds schema/size,
immutable gzip/hash, session-owner, restart/idempotency, bounded-retry and private
filesystem regression coverage, plus a browser test proving no external demo
requests. These do not establish physical iPhone transport/storage, real Auth,
Worker/R2 or D5/D6 release evidence. Real synchronization stays disabled. The
[dependency remediation record](m2-dependency-remediation.md) documents the patched
Capacitor SDK, clean full npm audit, locked native binary provenance and unsigned
simulator build. Physical regression and distribution of a rebuilt app must still
precede real session/network activation; existing installations are not updated
by a repository dependency change.

## M2 native authentication implementation evidence

[The native auth design](../architecture/authentication.md) adds nonce/state-bound
Apple AuthenticationServices, official Supabase ID-token verification, canonical
UUID-only ownership and device-only Keychain persistence. Generation/revision
checks prevent delayed sign-in/refresh from restoring a logged-out client session.
A non-secret logout latch fails closed on protected-storage errors. Bridge/SDK
debug logging is disabled; tokens never use browser/filesystem persistence. Tests
cover invalid credentials, refresh/restore/offline/logout races and cross-owner M2
checkpoint isolation. No Worker upload is wired. Native compilation and injected
tests are not proof of physical Keychain/backup behavior or real Apple/Supabase
acceptance; those remain explicit activation evidence. No CRA conformity claim.

## Commercial access follow-up verification

The 30-day device cache is bounded by the server grant expiry and bound to the native session and Worker origin. Swift model tests exercise the offline cap, earlier server expiry, refresh, backward wall-clock adjustment and elapsed-clock discontinuity. PostgreSQL 17 tests cover restricted migration authority and owner-scoped data admission. App Store decision fixtures exercise independent grant expiry and provider-reported status. Sandbox StoreKit transactions, the integrated entitlement transition matrix and the complete fenced provider deletion drill remain release gates.

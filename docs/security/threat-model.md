# Threat Model

**Status:** Living baseline for current TackWise cloud design.

## Assets

- Apple/Supabase user identity and authenticated sessions,
- GPS and race telemetry,
- race metadata and analysis results,
- free/paid licence entitlements,
- R2 objects and object access mechanisms,
- Supabase/Cloudflare/Apple credentials and server secrets,
- integrity of sync and analysis results.
- minimized product analytics data and any analytics credentials,
- App Store and beta entitlement state.
- pending race-upload reservations and unaccepted private R2 objects.

## Trust boundaries

- iPhone app to TackWise API,
- browser/Analysis app to TackWise API,
- Apple identity provider to Supabase Auth,
- TackWise API/Workers to Supabase,
- TackWise API/Workers/analysis jobs to private R2,
- client-local race data to cloud synchronization,
- future billing provider to entitlement state.
- client/API to analytics collection, if approved,
- App Store verification and privileged beta-entitlement administration to entitlement state.
- authenticated iPhone prepare/content/finalize requests through the Worker to private R2 and the PostgreSQL acceptance transaction.
- trusted backend producer to Cloudflare Queues/DLQ and route-less analysis consumer; PostgreSQL remains authoritative under [ADR-004](../architecture/decisions/adr-004-analysis-dispatch-lifecycle-and-cleanup.md).

## Key threats and baseline mitigations

### Broken object-level authorization / IDOR

**Risk:** One authenticated sailor accesses another sailor's race by guessing or substituting IDs.

**Mitigations:**
- opaque UUIDs,
- Supabase RLS on every user-owned table,
- server-side ownership checks for service-role operations,
- object access issued only after authenticated ownership validation,
- no trust in client-supplied `user_id`.
- server-issued cloud race UUIDs (separate from local IDs), scoped to the validated user at every phase; only the authenticated creation flow may issue IDs, and incoming UUIDs never provision or reopen gates,
- server-derived R2 keys; race UUID or object-key knowledge never grants access.

### Exposure of GPS/location data

**Risk:** Personal location/race tracks become public or leak through logs/object URLs.

**Mitigations:**
- R2 objects are private,
- no public bucket/listing,
- short-lived object-specific access only after authorization,
- no names/emails in object keys,
- no raw GPS payloads in ordinary logs,
- explicit deletion/export design.
- unaccepted objects are not application-readable and are removed by bounded, idempotent cleanup.

### Session/account theft

**Risk:** Stolen session permits access to cloud race history.

**Mitigations:**
- Sign in with Apple through supported Supabase flow,
- no custom password database,
- tokens/secrets never logged,
- secrets kept out of client bundles and source control,
- normal session expiry/logout behavior tested,
- account admission checked transactionally on every protected operation; an older but valid JWT does not bypass account closure or provision a missing gate.

### Service-role or infrastructure secret leakage

**Risk:** A leaked service key bypasses RLS or exposes storage.

**Mitigations:**
- service role only in trusted server-side configuration,
- never ship service keys to iPhone/browser,
- minimum required credentials/permissions,
- rotate compromised secrets,
- review logs/CI/configuration for accidental disclosure.

### Malicious or malformed race uploads

**Risk:** Oversized/corrupt payloads cause parser failure, excessive cost or compromise.

**Mitigations:**
- authenticated upload,
- preliminary entitlement check before transfer and authoritative recheck at finalize,
- separate hard limits for declared/actual compressed bytes, expanded bytes, samples/events and processing time,
- bounded gzip decompression that aborts before the expanded limit to resist gzip bombs,
- UTF-8, JSON, schema/format version, numeric/range and timestamp validation,
- SHA-256 integrity metadata,
- safe parser behavior and bounded analysis resources,
- reject conflicting content for an existing immutable race UUID,
- no accepted database row and no free-counter consumption until the validated object exists.

### Free-tier/licence abuse

**Risk:** Client manipulates counters or parallel uploads exceed free allowance.

**Mitigations:**
- server-authoritative entitlement state,
- service-role-only PostgreSQL acceptance operation that returns a matching accepted retry first, then locks the entitlement and reservation only for a new acceptance,
- unique race UUID plus atomic race insert/free-counter update for exactly-once first-three-races accounting,
- no client writes to entitlement/counter fields,
- rate/abuse controls at API boundary.

### Replayed requests and cross-store inconsistency

**Risk:** Retries, concurrent finalize calls, lost responses, or an R2/database partial failure create duplicate races, double-consume free allowance, expose orphaned objects, or lose an accepted recording.

**Mitigations:**
- race UUID as the idempotency identity and immutable prepared version/digest/size,
- identical prepare/content/finalize retries return or converge on the same result,
- row locking and unique constraints in the authoritative acceptance transaction,
- R2 object validated and stored before database acceptance,
- unreferenced private objects remain inaccessible and recoverable by retry,
- scheduled cleanup rechecks accepted references before deleting expired objects,
- analysis begins only from an accepted `races.sync_state = uploaded` row.

### Analysis delivery, stale workers and cleanup races

**Risk:** Duplicate/missed delivery, stale leases or uncertain provider outcomes duplicate work, publish a stale result, delete accepted telemetry or leave permanent personal-data orphans.

**Accepted mitigations (implementation deferred):** [ADR-004](../architecture/decisions/adr-004-analysis-dispatch-lifecycle-and-cleanup.md) makes PostgreSQL authoritative, requires database uniqueness for race/version and consistent ownership, and fences completion against lease loss. Queue messages contain only race UUID and analysis version; the trusted route-less consumer resolves all storage metadata server-side. Historical runs cannot change current race state. Dispatch, processing and cleanup have finite persisted attempt budgets, safe terminal errors and manual escalation.

Cleanup must verify accepted PostgreSQL state, exact object identity and current claim before deletion, and coordinate with finalize, renewed reservations and in-flight content writes. Grace time alone is not concurrency protection. Provider uncertainty preserves durable references for idempotent recovery. Before beta, a separate cross-store deletion workflow must prevent cascades or late workers from orphaning/recreating personal data.

Analysis browsers use authenticated owner-scoped Worker APIs only. A reviewed forward migration must restrict current direct visibility of object keys/internal fields before client rollout. Analysis/maintenance logs contain safe correlation/phase/category information, not GPS payloads, user UUIDs, object keys, digests, tokens or provider bodies. Production enablement requires operational and CPU/memory/R2 evidence with separate fail-closed gates.

### Paid/beta entitlement forgery

**Risk:** A client claims paid or TestFlight access, or obtains indefinite beta access.

**Mitigations:**
- server-controlled `plan`, `access_source`, status and expiry,
- no trust in client `isTestFlight`/build flags,
- UUID-scoped, expiry-bounded beta allowlisting and server revocation,
- operator-only, narrowly scoped beta mutation with durable, minimized server-only audit evidence; no public admin HTTP endpoint,
- server-side App Store verification before `access_source = app_store`,
- beta and paid access never consume the atomic free counter.

### Analytics over-collection

**Risk:** An SDK, event schema or provider leaks location/race data or creates unapproved profiling.

**Mitigations:**
- provider/SDK is deferred,
- separate minimized non-location event flow,
- prohibit GPS, race payloads, tokens, secrets, Apple identifiers and email,
- privacy/security, retention and legal-basis review before collection.

### Dependency compromise

**Risk:** Third-party package or service vulnerability affects TackWise.

**Mitigations:**
- minimize dependencies,
- lock/version dependencies,
- keep supported versions updated,
- maintain vulnerability handling and security-update process,
- document material new external trust/dependency decisions.

### Denial of service / cost abuse

**Risk:** Repeated uploads/analysis create unexpected Cloudflare/Supabase cost.

**Mitigations:**
- authentication before expensive operations,
- file size and processing limits,
- rate limiting/abuse detection where required,
- cache/store reusable analysis results rather than recompute on every view,
- bounded staged-object retention and orphan cleanup,
- monitor usage/cost before scaling paid tiers.

## Race safety boundary

Cloud compromise or outage must not prevent race-critical local functions such as timer, GPS, speed, VMG and recording. Cloud services are synchronization/analysis infrastructure, not a required control path during racing.

## Reassessment triggers

Update this threat model before introducing:
- public/live race sharing,
- team/coach access to another user's races,
- social features,
- payment/billing integrations,
- new sensors or personal-data categories,
- public APIs,
- substantially different cloud/storage architecture.

### Commercial access

Threats include cross-account receipt reuse, expired or out-of-order subscription events, sandbox access leaking into production, and instrument speech exposing a locked value. The trusted Worker verifies the Apple environment and account binding, then serializes grant updates with account admission. StoreKit transaction identifiers and notification contents stay out of request logs. The SQL acceptance check retains ownership and reservation checks, locks account and race admission first, and preserves matching accepted retries. Verify TW-D5-005 and TW-D5-006 on the affected upload path before production policy changes.

Offline grant issuance runs in the native auth bridge. It binds a fixed HTTPS Worker response to the Keychain session and stores the grant in a device-only entry. A device-only wall-clock high-water mark and continuous elapsed clock limit offline validity while allowing normal relaunch and reboot. Wall-clock manipulation can affect offline access; cloud access remains server-authorized. The browser does not persist or write that grant. Account switching cannot carry forward an active-race override.

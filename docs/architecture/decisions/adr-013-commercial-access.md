# ADR-013 Commercial access

## Status

Product policy approved. Implementation is in coordinated draft PRs. Live pilot and release verification are pending.

## Decision

This decision supersedes the first-three-races allowance and unresolved billing product choices in ADR-001 and the commercial admission policy in ADR-003. The upload protocol, ADR-002 beta administration, private storage, ownership, retention and deletion fences remain applicable.

The server resolves effective access from Beta, App Store and one-time Trial grants. Effective access priority is paid Pro, Beta, Trial, then Free. Approved TestFlight testers receive a manually administered, account-bound Beta grant with the fixed administrative expiry 2050-01-01; the grant remains until an operator revokes it. Adding a person to Apple's TestFlight tester list does not automatically grant TackWise access: the operator must separately grant Beta to that person's Supabase UUID. Removing a tester from TestFlight likewise requires a separate audited Beta revocation. The owner accepts that a Beta grant also applies to the same TackWise account in a public App Store installation until revoked. Purchasing Pro leaves the original Beta and Trial dates intact. Revocation returns the account to the next still-valid grant. Trial activation requires authenticated consent and an atomic server-time write. An existing trial start is immutable and retries return the original result. Beta access cannot consume the trial.

New race admission requires effective Pro access at the existing authoritative SQL admission boundary. Previously accepted idempotent retries remain valid, and accepted analysis jobs may finish. Commercial access controls private advanced analysis independently of owner-only listing, export and deletion. During the pilot, only explicitly enrolled synthetic accounts use commercial admission. Non-enrolled accounts retain legacy admission, counters and responses. Under commercial admission, new acceptance does not increment the Free counter.

The iPhone enforces instrument access at presentation and speech boundaries. The existing calculations, countdown and recording continue offline. Each successful verification refreshes the account-scoped offline window to the earlier of the verified grant expiry and 30 days. The native auth bridge fetches the verified result over HTTPS from a build-configured Worker origin and stores it in the device-only Keychain, bound to the current account and installation. Commercial instruments remain available to an already authorized race until it finishes. Account switches, sign-out and confirmed revocation invalidate access. The device-only Keychain retains a wall-clock high-water mark across relaunch and reboot. Continuous elapsed time is used when available; the wall clock provides a fallback after reboot. Clock manipulation can affect offline validity and server authorization remains authoritative. Offline data never authorizes Worker actions.

The annual App Store product uses the product ID `se.tackwise.pro.annual` and the localized StoreKit price. The owner-approved Swedish introductory price is SEK 299 for the first year and SEK 399 per year thereafter (owner confirmation 2027-01-01). The purchase screen uses the current localized StoreKit price. The owner will update App Store Connect accordingly. StoreKit account binding uses the existing opaque account UUID. The server verifies the application, product, environment, account binding, current transaction state and expiry using Apple's supported verification interfaces. Cancellation leaves access valid through the verified paid period. Billing retry alone grants no access. Signed grace-period evidence can authorize access until its verified end. Notifications reconcile from current Apple status, and bounded periodic reconciliation covers missed notifications. Sandbox verification uses dedicated synthetic accounts and a separately gated Worker route on existing infrastructure; production entitlements must reject sandbox transactions.

## Security and privacy evidence

Keep billing credentials server-side. Retain only the account binding, transaction identifiers and state needed to prevent reassignment or stale updates and to reconcile an active subscription. Account erasure covers this data, subject to a documented retention obligation. Never log transaction payloads. Update the GDPR inventory and processing record and confirm the public privacy notice before production billing.

CRA verification covers direct API admission, cross-account isolation, stale and duplicate billing events, offline account switching, and deletion races. Record local verification for affected ADR-007 controls alongside the implementation. Keep production deletion and billing gates subject to their existing release approvals.

For simulator or sandbox testing on existing infrastructure, set `VITE_COMMERCIAL_API_ORIGIN` and the Xcode build setting `TACKWISE_COMMERCIAL_API_ORIGIN` to the same isolated HTTPS Worker origin and use a build bound to that environment's Auth project. Leave commercial access disabled in builds that lack a verified environment.

## Native validation and distribution

For local StoreKit testing, add `ios/App/TackWiseLocal.storekit` to Xcode and choose it under the App scheme’s Run options. Keep that setting local to the test scheme. Set `VITE_COMMERCIAL_BILLING_ENABLED=true` only for billing validation with configured verification. Leave it unset for the Trial/Beta pilot. Use the transaction manager to exercise purchase, cancellation, pending approval, renewal, expiry and restore. The local catalog price is a fixture. The app still requires a genuine account and backend verification to grant paid access. Xcode transactions cannot complete the server verification flow.

The owner intends to retain the individual Apple Developer membership and has withdrawn the conversion request. Apple confirmation is pending. For a physical pilot build, use the existing bundle identifier `com.anflyg.sailraceapp`, confirm signing and Sign in with Apple on the existing team, and build with `VITE_COMMERCIAL_ACCESS_ENABLED=true`, the approved public Supabase configuration and matching commercial origins. Install through Xcode with a development profile for the registered device. For TestFlight, increment the build number, archive with distribution signing, upload to the existing App Store Connect record and assign internal testers. The Trial/Beta pilot can proceed independently of configuring the subscription when existing Apple signing and authentication work. Leave the local StoreKit configuration disengaged for Sandbox and TestFlight.

The app build and launch passed on the dedicated Xcode Simulator and the built app contained the annual product ID. Synthetic UI fixtures covered Free, Trial, Pro, Beta, locked heading, SOG, offline expiry, active-race continuity and account switching. The native signed-account restart and purchase lifecycle still require a configured test session.

### Owner iPhone Sandbox verification

On 31 December 2026–1 January 2027 the owner reported successful Apple sign-in, annual Sandbox purchase at SEK 349 (the price reported for that historical Sandbox test, not the approved launch pricing above), Trial-to-Pro transition, subscription management, restore, cancellation with access retained to expiry, and automatic return to Trial after expiry. The owner confirms the original Trial expires 28 January 2027. Server evidence in tackwise-api PR #60 confirms an owner-bound verified Sandbox subscription, the Trial expiry on that date and no production App Store subscription row. Its recorded expiry advanced by one hour; the renewal count, cancellation state and signed notification processing remain unverified. Revocation still requires testing. After testing, disable Sandbox traffic and remove the temporary Sandbox Worker service-role and Apple secrets. Least-privilege database access is required before wider commercial release.

## Account closure in Settings

The iPhone exposes a signed-in Account action for deletion in explicitly configured isolated iOS builds. Confirmation explains permanent account and cloud erasure, local copies, export before closure, and separate Apple subscription cancellation. The native client sends a bodyless request to the configured isolated HTTPS API with the existing session for the confirmed owner. An ambiguous response can be retried explicitly. HTTP 202 is acknowledgment only.

The Worker verifies the owner and reuses the service-only ADR-006 request. The transaction closes account admission and records the job together. Retries reuse it without reopening admission, resetting attempts or overriding a recovery state. Closing the gate rejects new covered upload work, while already-dispatched writes remain subject to ADR-007 fencing. The client keeps the session available for retries until the existing Auth lifecycle invalidates it. No billing action is performed by this workflow.

The completion boundary remains ADR-006: enumerate owned races and pending uploads, resolve fenced raw and derived objects, remove covered relational and analysis state, then remove Auth after nothing relies on its ownership references. Preserve references on uncertain provider outcomes and escalate exhausted jobs. Review lawful retention, backups and recovery before completing the D6 drill or enabling production.

## Retention after subscription expiry

Previously uploaded race data is retained for at least three months after subscription expiry unless the user deletes it. TackWise may delete it thereafter. Longer retention requires a documented purpose and review under GDPR storage limitation. This decision does not require automatic expiry-based deletion; user deletion remains governed by ADR-006.


## Approved TestFlight Beta administration policy (2027-01-01)

Use the existing operator-only, audited Beta grant/revoke mechanism. Grant each approved TestFlight tester against their existing TackWise Supabase UUID with `valid_until = 2050-01-01T00:00:00Z`. Maintain the TestFlight list and TackWise Beta grants manually: grant after adding a tester; revoke after removing a tester. No Apple tester-list synchronization, automatic TestFlight detection, new infrastructure or application code is required. The owner accepts that a Beta grant is account-bound rather than installation-bound and therefore also applies to public App Store installations until revoked. Preserve paid Pro priority, Trial history and dates, existing entitlement fallback and the 30-day offline access cap.

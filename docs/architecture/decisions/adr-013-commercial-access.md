# ADR-013 Commercial access

## Status

Product policy approved. Implementation and release verification are pending.

## Decision

This decision supersedes the first-three-races allowance and unresolved billing product choices in ADR-001 and the commercial admission policy in ADR-003. The upload protocol, ADR-002 beta administration, private storage, ownership, retention and deletion fences remain applicable.

The server resolves effective access from independently expiring beta, App Store and one-time trial grants. An active App Store grant takes presentation precedence, followed by beta and trial. Trial activation requires authenticated consent and an atomic server-time write. An existing trial start is immutable and retries return the original result. Beta access cannot consume the trial.

New race admission requires effective Pro access at the existing authoritative SQL admission boundary. Previously accepted idempotent retries remain valid, and accepted analysis jobs may finish. Commercial access controls private advanced analysis independently of owner-only listing, export and deletion. Existing upload counters and response fields remain available for older clients. New acceptance does not increment the counters.

The iPhone enforces instrument access at presentation and speech boundaries. The existing calculations, countdown and recording continue offline. The account-scoped cached grant expires at the earlier of the grant expiry and seven days after verification. An authorized race can retain its access until recording ends when connectivity is interrupted. Sign-out, account changes and confirmed revocation invalidate the grant. Clock rollback invalidates cached access until a fresh verification.

The annual App Store product uses a product ID supplied by the owner and the localized StoreKit price. The Swedish launch price is SEK 299 per year and the planned regular price is SEK 399. StoreKit account binding uses the existing opaque account UUID. The server verifies the application, product, environment, account binding, current transaction state and expiry using Apple's supported verification interfaces. Local and sandbox transactions are accepted only in isolated verification environments.

## Security and privacy evidence

Keep billing credentials server-side. Retain only the account binding, transaction identifiers and state needed to prevent reassignment or stale updates and to reconcile an active subscription. Account erasure covers this data, subject to a documented retention obligation. Never log transaction payloads. Update the GDPR inventory and processing record and confirm the public privacy notice before production billing.

CRA verification covers direct API admission, cross-account isolation, stale and duplicate billing events, offline account switching, and deletion races. Record local verification for affected ADR-007 controls alongside the implementation. Keep production deletion and billing gates subject to their existing release approvals.

For isolated simulator or sandbox testing, set `VITE_COMMERCIAL_API_ORIGIN` to the isolated HTTPS Worker origin and use a build bound to that environment's Auth project. Leave commercial access disabled in builds that lack a verified environment.

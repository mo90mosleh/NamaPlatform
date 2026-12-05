# NamaPlatform account lifecycle release candidate

The Pages frontend still uses Supabase Auth. The account lifecycle API is a Supabase Edge Function in `presentation/supabase/functions/nama-accounts`. The current Pages configuration leaves `accountLifecycle` disabled. Enable it only once the NamaPlatform demo database migration, Edge Function, session checks and mail delivery have been validated together. The release target is `v1.0.1`. The existing `v1.0.0` tag points to `3f5cc564` and is immutable.

## Accounts and access

The organizational person is the source of the displayed name, photograph and assignments. The account table keeps the link, username, email, activation state and legacy SSO provider reference. It contains no password. The new foreign key protects linked people and allows pre-existing rows to remain while the operator checks older links. An account requires a person that already exists in the demo database. A person added only to a browser overlay must be registered in the authoritative dataset before linking.

The established shared ADMIN and VIEWER identities maintain their special server-side checks. An individual user keeps the existing position-scoped access model. Managers assign multiple organizational positions through the chart and grant capabilities from the position-access screen. Admins can create inactive local accounts and explicitly activate them. The account endpoint protects the shared administrator and viewer from looking like ordinary person accounts.

Supervisor operations validate the caller against Auth and the current database session. Deactivation first closes application data access, then bans the Auth user and revokes sessions. An administrator password reset revokes the target's sessions. Self-service verifies the previous password through Auth, then re-establishes the caller's session with the replacement password. The existing SSO configuration remains supported. Local password UI and server operations use Auth's primary provider and the registered SSO provider marker to distinguish external accounts. Active Directory connectivity and configuration belong to a future release.

## SMTP and recovery

Set the following in the NamaPlatform demo Edge Function environment through its secure settings.

| Setting | Purpose |
| --- | --- |
| `NAMA_APP_URL` | Exact HTTPS Pages application base, including its trailing slash. This fixes the recovery redirect and email branding base. |
| `NAMA_SMTP_ENDPOINTS` | JSON mapping from allowed hostname and port to a pinned IP literal. Keep the mapping current when the relay changes addresses. |
| `NAMA_SMTP_KEY` | Base64-encoded random 32-byte AES-GCM key. Preserve it securely and replace the saved SMTP password if rotating the key. |

The Edge runtime supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. The service key stays in the Edge runtime. Set a compatible Auth password policy for this deployment. Cloud mode (default) accepts only pinned public unicast addresses. On premises, set `NAMA_SMTP_DEPLOYMENT=on-premises` to also permit explicitly pinned private IPv4 and IPv6 unique-local addresses. Loopback and link-local remain blocked. Use the exact lower-case host or IP and port as the map key, for example `{"relay:2500":"10.20.30.40"}`. An empty map permits no connections. Configure ports from 1 to 65535 subject to runtime network restrictions.

SSL/TLS is recommended. STARTTLS requires the upgrade. None permits a pinned unauthenticated relay. Plaintext authentication additionally requires both `NAMA_SMTP_ALLOW_PLAIN_AUTH=true` on the server and explicit administrator consent in the saved settings. Plaintext can expose recovery links and credentials in transit. Disabling SMTP preserves saved credentials and disables recovery and relay tests.

Use an SMTP port the hosted Edge runtime supports, preferably 465 with TLS or 2525 with required STARTTLS. Use the hostname covered by the relay's certificate. Passwords are encrypted with an authenticated cipher and a per-write nonce. The API returns a configured indicator, settings, and a coarse most-recent delivery status. A test email reports success when the relay accepts the recipient.

The application sends a Persian RTL email using a single-use Supabase recovery token. Requests are rate-limited and return a neutral Persian response regardless of account eligibility or relay outcome. The response describes handling of the request without claiming delivery. Disabled SMTP returns an explicit unavailable message. The fragment holding the recovery token is removed from the URL after the form opens. Recovery requires an enabled relay permitted by deployment policy, a local active account and a registered email. Configure the Auth OTP expiry for the demo and validate expiry and reuse with a disposable user.

Before enabling the feature, review the demo project's native Auth recovery settings and test direct API behavior for external, inactive and revoked sessions. If native endpoints permit password changes or recovery outside these controls, keep the rollout disabled until the project has an effective restriction. Keep SMTP disabled for the release when relay credentials are unavailable. Administrator password resets and self-service changes are independent of SMTP. Before enabling email recovery, test mail through an approved relay in the actual Edge runtime. Real delivery remains unverified.

## Migration and rollback

The connected hosted preflight recorded `20261205180827` (`nama_account_lifecycle`) in the ledger of NamaPlatform project `fntidoyddwhwncplocno`. The repository filename now matches that version. It contains the same SQL previously named `20261202130000_nama_account_lifecycle.sql` at commit `bc1d1a51786db49a657e71e36a53763db3654f73`. The hosted project already has this migration and version 2 of `nama-accounts`. Skip both deployment steps there. Keep legacy account administration closed until the hosted Auth and Edge session tests pass and the new Pages interface is active. SMTP is disabled.

1. Confirm the project reference belongs to NamaPlatform. Record the deployed Pages commit and create a database backup using Supabase's supported backup procedure. Verify restore access. The local Git rollback point is `rollback/nama-before-account-lifecycle` at `e71746d`.
2. Run `20261205180827_nama_account_lifecycle.sql` on a disposable project first. Verify existing shared and personal accounts retain access and inspect historical person links before validating the foreign key. Check direct API access after revocation, provider restrictions and all credential operations with disposable accounts.
3. Deploy the Edge Function to the demo project with the versioned config. Verify the service credential grants and hosted authentication flows, then enable `accountLifecycle` in the Pages config and deploy through GitHub Actions. Keep existing account passwords during validation.
4. If rollback is needed, turn off the lifecycle flag and restore the earlier Pages artifact. To restore legacy account writes, restore the previous SQL grants and policies using the pre-migration backup as the source of truth. Keep new accounts, person links and mail settings in a protected backup. Do not overwrite credentials and sessions changed after the backup with an unreviewed full restore.

During targeted rollback, keep the scoped snapshot function and its session and position dependencies in place. If those dependencies must be reverted, revoke authenticated execution of both snapshot entry points within the same transaction before reverting them. Keep direct table access and execution of snapshot_unchecked closed. Restoring legacy account administration must not restore personal access to the full snapshot. Reopen snapshot access only after raw RPC tests pass for personal, shared viewer and administrator sessions.

## Local verification

From `presentation`, run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:e2e`. Run Deno check, lint and tests from the Edge Function directory. The SQL fixtures in `presentation/tests` can be loaded into a disposable PostgreSQL database before the existing account, position-access, My Goals and login-gate migrations and the lifecycle migration. Apply `account-lifecycle.sql` after the migrations to exercise actual PostgreSQL constraints and RLS.

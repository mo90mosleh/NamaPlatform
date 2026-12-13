# NamaPlatform commercial deployment runbook

## Scope and approval

The initial E4U profile enables Organizational Chart and KPI, plus explicitly configured shared capabilities. Use an isolated deployment and synthetic data for hosted acceptance. Creating a project, applying a migration, enabling a provider, issuing credentials and exposing a hosted URL require product-owner approval for the specific target. No external resource has been provisioned in this phase.

## Components and origins

| Component | Hosting and state |
| --- | --- |
| Portal | Static commercial build on a dedicated HTTPS origin. It contains runtime connection settings and a browser publishable key. |
| PostgreSQL | Dedicated commercial database and private `nama_commercial` schema. The PostgreSQL operator owns entitlements, deployment readiness and report registry records. |
| Auth | Dedicated Supabase Auth realm for the organization. Native session JWTs are checked against active Auth session rows and memberships on every protected RPC. |
| Account handler | Supabase Edge Function `nama-commercial-accounts` or compatible Deno deployment behind the same gateway. This is the only new component with a provider administration key. |
| Namayar | Read-only named PostgREST RPC and browser-based interpretation. There is no separate AI server, model deployment or external AI dependency for this mode. |
| Namasaz | Confirmed form operations use authenticated PostgREST and the same KPI writer as the ordinary workspace. |
| Power BI | Optional authenticated organizational embedding on `app.powerbi.com`. It requires an approved report and Azure/Power BI access for the viewer. |
| Demo feedback | Browser-local only. Both the commercial policy and explicit demo build configuration must enable it. |

GitHub Pages can serve fingerprinted JS and CSS and the static hash-routed portal. It cannot run Auth, PostgreSQL, the account handler or hosted report authorization. Use a dedicated approved origin with the ability to configure appropriate document caching, frame and connection restrictions. A separate static host is suitable when the standard Pages domain is shared with another application or has no necessary header controls. Keep the public demo origin and assets independent.

## Local validation

From `presentation`, run `npm run build`, `npm run typecheck`, `npm test`, `node scripts/check-route-coverage.mjs`, and the Playwright suite with the installed Chromium path. Run `bash scripts/check-commercial-rest.sh` for actual PostgreSQL/PostgREST and Chromium with signed fixture sessions. Run `bash scripts/check-commercial-provider.sh` with Docker and Deno for the real local GoTrue and account-handler check. The disposable services bind only to loopback. `scripts/check-commercial-integrations.sh` accepts a fresh disposable PostgreSQL container ID for the SQL assertions.

## Provision the approved target

1. Confirm the deployment identifier, organization UUID, dedicated Auth origin, portal origin, operator customer data owner, backup, rollback point, browser audiences and whether this is an isolated demonstration. Keep production signup disabled for managed deployments unless a separately approved identity flow requires it.
2. Use a Supabase-compatible database and its actual `auth.users`, `auth.sessions`, `auth.uid()` and `auth.jwt()`. Verify the installed Auth schema includes `auth.sessions.created_at` and that the approved GoTrue uses a verified session UUID claim. Never use the fixture Auth helpers on a hosted database.
3. Apply the base `presentation/schema.sql`, `security.sql`, `portal/pages-auth.sql`, and `portal/kpi-org-links.sql` as appropriate to the new target. Install approved directory migrations before the commercial grant cutover. Confirm the schema and data versions in a new transaction before importing data.
4. Apply `presentation/supabase/commercial/01-kpi-storage.sql` through `08-reports.sql` in order after the last legacy grant. Review access from `anon`, `authenticated`, and the account service role. Expose `public` through PostgREST and keep `nama_commercial`, `portal_auth` and direct domain tables private. Keep legacy functions, packaged snapshots, service-role demo adapters and the unrestricted Worker away from the target.
5. Provision the approved organization and isolated synthetic dataset. Validate person, department, position, assignment and KPI references before exposing the app. Insert the private singleton deployment row, then establish an independently authorized owner/admin Auth member. A customer admin can create managed viewer accounts for existing people and assign the enabled category grants. Existing Auth identities may be linked only through reviewed operator onboarding after confirming the person, the provider identity and absence of conflicting membership. Do not copy passwords or provider secrets into application tables.
6. Compile the trusted configuration with `node --import tsx scripts/compile-commercial-policy.mjs commercial DEPLOYMENT_ID ORGANIZATION_UUID EXPECTED_GENERATION POLICY.json`. Inspect the compiler diagnostics and apply its SQL only through the trusted operator connection after comparing generation and scope. The policy must list both purchased and enabled Chart/KPI, Namasaz groups for those modules, Namayar and tours. Omit Process, OKR and their dependent capabilities. Enable `core.feedback` only for the synthetic demonstration. Add both `integration.power_bi` and `kpi.power_bi` only when a report is approved.
7. Stage readiness in `nama_commercial.deployment`. Default flags are off. Enable `account_provider` after the handler is available, and `account_recovery` only after a real mail and recovery smoke test passes. Set the private readiness keys `assistant.namayar`, `admin.namasaz.org_chart`, `admin.namasaz.kpi` and optionally `kpi.power_bi` to true only for the workflows accepted in this environment. Validate each through an authorized snapshot and direct negative tests. The anonymous capability manifest continues to expose only enabled Chart/KPI promotional identifiers. The anonymous login-options function exposes only two readiness booleans.

The following is a synthetic E4U demo policy template. Replace the deployment and organization identifiers with the trusted values for the approved instance. Remove `core.feedback` for customer production. Add Power BI only after report-owner approval.

```json
{
  "schemaVersion": 1,
  "deploymentId": "e4u-isolated-demo",
  "organizationId": "00000000-0000-4000-8000-000000000001",
  "revision": "1",
  "entitledModules": ["org_chart", "kpi"],
  "enabledModules": ["org_chart", "kpi"],
  "enabledCapabilities": ["assistant.namayar", "admin.namasaz", "admin.namasaz.org_chart", "admin.namasaz.kpi", "core.tours", "core.feedback"],
  "enabledIntegrations": []
}
```

## Account handler configuration

Deploy the checked-in Deno function from `presentation/supabase/functions/nama-commercial-accounts` against the dedicated Auth and REST gateway. It imports the existing legacy password and identifier validators. Ensure its sibling policy module is bundled with it. Require HTTPS and configure the deployment gateway to allow public requests to the login action, including browser publishable keys supported by the gateway. The handler itself verifies all privileged actions with Auth and rechecks the database session. Its matching CORS origin is derived from `NAMA_APP_URL`. Allow POST and preflight, and keep service credentials entirely server-side.

| Name | Location | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Handler server | HTTPS URL of this deployment's Supabase gateway. |
| `SUPABASE_ANON_KEY` | Handler server | Auth public client key for password sign-in and user verification. |
| `SUPABASE_SERVICE_ROLE_KEY` | Handler secret | Provider user administration and the single service-only account RPC. Use the supported service-role credential for the target gateway. |
| `NAMA_APP_URL` | Handler server | Exact HTTPS portal URL, with no query or hash. Configures the allowed request origin. |
| `url`, `publishableKey` | Static build connection file | This deployment's gateway URL and public browser key. |
| `demonstration` | Static build connection file | Boolean, true only in the approved synthetic demo. Defaults to false. |

Use the provider's existing SMTP configuration and sender approval mechanism for recovery. Configure the approved recovery email template to point to the portal URL with `#nama-recovery={{ .TokenHash }}`. The user may also paste the original provider verification URL into the portal. The account handler verifies the one-time token for the active account and clears old sessions. Verify real delivery, correct portal origin, expiration and invalidation. The native sign-in path is independent of SMTP. Keep public recovery hidden until the isolated hosted test has passed. Identity federation, directory synchronization and local models are outside this runbook.

## Package and validate the frontend

Build locally using `npm run build`, then `node scripts/build-commercial-pages.mjs CONNECTION.json`. The output is `presentation/commercial-pages`. The connection file must contain only the fields listed above. Keep release artifacts immutable by SHA and serve HTML with no-store. Fingerprinted assets can use immutable caching. Check the commercial package has no snapshot, customer fixture records, service-role key, demo-management config or reference to a legacy service endpoint. The portal needs HTTPS access to the configured commercial gateway. The hosted report mode additionally needs the approved Power BI origin in the browser's frame policy. Keep TLS verification in place.

## Power BI operator setup

Have the report owner approve the dedicated report and workspace IDs and set the service's organization, tenant, workspace and report ACLs. Insert the approved references into `nama_commercial.reports` and explicit viewer grants into `nama_commercial.report_members`. The application generates a protected organization-embed URL from the two UUIDs. The registry does not store a password, token, public Publish-to-web URL or arbitrary iframe URL. The report service remains the access authority. With no authorized report, the portal does not display a reports workspace. Power BI service-principal/app-owns-data embedding would require a separately approved token service.

## Hosted acceptance checklist

- Test real HTTPS and exact CORS from the isolated portal origin. Verify deployed migrations, readiness, runtime config, anonymous manifests and stable generation on the real gateway.
- Use prepared synthetic identities. Verify initial owner sign-in, provision and link, unique username, activation, grants, self/admin password change, logout, deactivation and revocation of a previously signed-in browser. Exercise the configured SMTP recovery flow end to end before advertising it.
- Verify Chart, position and department KPIs, actuals, targets, history, scoped search, guided help, Namayar and confirmed Namasaz writes. Repeat with a restricted viewer, a removed grant and an integration outage. Verify disabled Process/OKR requests never return records.
- If an approved Power BI report exists, test with a report-authorized and unauthorized provider identity, including externally opened URLs. An iframe opening in the portal does not establish provider authorization.
- On a demonstration configuration only, verify feedback selection, review, deletion and redacted export. Review user-entered notes before sharing. Validate desktop and mobile layouts and sign-off on the exact build SHA.
- Approve public access only after hosted and data-handling acceptance. Optional external integrations may remain disabled while the core runs.

## Rollback

Remove ingress for a compromised or incompatible candidate. Disable affected readiness keys and hide recovery, report links and demo feedback as appropriate. For an entitlement correction, publish a corrected generation from the verified policy. Restore the last compatible static artifact and retain the additive account, KPI, authorization and report records. Leave the commercial RPC allowlist intact and preserve backups for audit. Recover an incompatible database in a new isolated instance from the verified recovery point before switching traffic. Keep hosted rollback and policy changes in the approved operator workflow.

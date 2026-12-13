# EforU 1.0.1 commercial release candidate

## Scope and evidence

This checkpoint starts at modular commit `b6cf8b351883dde0751dd161b9e3f9f20c82f9e8`. The EforU profile licenses Organization Chart and KPI Management. The commercial browser runner exercises both artifacts emitted by the commercial builder using synthetic records, signed fixture sessions, a real PostgreSQL database and real PostgREST on loopback. The independent provider suite exercises actual GoTrue, Deno and PostgREST for account creation, username sign-in, grants, both password-change paths, one-time recovery and session revocation. Its mobile browser check goes through the packaged portal and actual provider for username login, password change, re-login and revocation.

The fixture checks the authenticated payload, anonymous promotion, direct routes, search, dashboard, navigation and Namayar for restricted Process and OKR records. False policy flags describe unavailable modules. Shared static assets may contain code for other profiles. The browser checks desktop and mobile layouts, logged-out readiness, account administration, guided tours, conditional Power BI, Namasaz confirmation, profile links and demonstration feedback. The production artifact starts without demonstration feedback, sample charts or locally generated measurements.

KPI definitions retain department or position ownership. Independent periodic targets and actuals use PostgreSQL. The checks cover both revision histories, stale and concurrent writes, refresh, a separate browser context and a different authorized identity. Browser storage holds chart preferences. Values and revisions come from the server. An unauthorized pending write preserves its unsaved draft and leaves the server history intact.

## Authorization and readiness

| Audience or function | Current behavior and release implication |
| --- | --- |
| Authorized administrator | Can write KPI definitions, actuals and targets across the deployment. Administrators also manage linked viewer accounts and authorized commercial Namasaz workflows. |
| Restricted viewer | Managed accounts receive module-level Chart, KPI and eligible Power BI grants. KPI grants permit reading deployment-wide KPI definitions and values. Views can filter by department or position for navigation. Those filters do not enforce row-level visibility. |
| Directory data | The organization-scoped snapshot carries shared departments, positions, people and assignments. Directory contact fields are part of the ordinary snapshot. Namayar provides a narrower projection. Confirm the audience for shared directory and KPI read access before loading customer data. |
| Delegated KPI entry | Unsupported. The writer RPC requires an administrator. A person association, department or position link gives no delegated write authority. Managed viewer accounts cannot be promoted through the customer-facing account flow. |
| Organization isolation | One organization and one deployment per database. Membership, session validity and organization ownership are checked. The isolated suites exercise non-members and foreign identifiers. A shared multi-customer database is outside this design. |
| Password recovery and reports | Recovery is gated by account-provider and recovery settings. An actual local GoTrue token was tested. Hosted SMTP delivery remains open. Power BI requires a configured authorized report and the provider's own ACL. The browser suite intercepts the external report request. |

A controlled demonstration can proceed to isolated infrastructure acceptance using synthetic data, an operator account and viewers allowed to see the demonstration dataset. A routine multi-user rollout is on hold where users require KPI entry without administrator authority or where department, position, person or KPI reads must be segregated. Per-person KPI assignments and hierarchical entry are v1.1.0 work. E1 leaves that authorization model unchanged.

## Minimal self-hosted topology

A dedicated Ubuntu 24.04 LTS VPS with 4 GB RAM is feasible for a low-concurrency controlled demonstration, subject to a staging smoke and resource check. Serve the static commercial build on one dedicated HTTPS origin. Place PostgreSQL 17, GoTrue 2.184.0, PostgREST 13.0.4 and Deno behind a lightweight reverse proxy such as Caddy or Nginx. Reserve private listeners for the backend services. Serve fingerprinted assets with immutable caching and reload the HTML without caching so configuration changes can take effect. Install a tested backup and restore path before loading customer data.

| Route | Upstream contract |
| --- | --- |
| `/` and static files | Serve the commercial artifact. Hash routes remain browser-side. |
| `/auth/v1/*` | Forward to GoTrue with the prefix removed. Preserve the external scheme and host, and set the approved origin and redirect allowlist. |
| `/rest/v1/*` | Forward to PostgREST with the prefix removed. Preserve bearer authorization and PostgREST status and cache headers. Anonymous requests are needed for the two narrow login RPCs. |
| `/functions/v1/nama-commercial-accounts` | Forward to the Deno handler. Support POST and OPTIONS, preserve bearer authorization and Origin, and enforce the handler's body and origin constraints. Browser requests with a publishable key must reach login. The handler verifies protected actions against Auth and the database. |

### Database, roles and JWTs

- The tested application install uses PostgreSQL 17 built-ins, including `gen_random_uuid()`. Its schema, RLS and commercial SQL do not explicitly install any application extensions. Let the pinned GoTrue version manage its Auth schema and verify its own migration prerequisites on the target.
- Keep the data and named RPCs in `public`, Auth records in `auth`, owner enrollment in `portal_auth`, and commercial state in `nama_commercial`. Expose only `public` through PostgREST. Apply the base scripts and the commercial migrations in the order in the runbook. The fixtures supply request claim helpers because standalone GoTrue does not provide the Supabase database helper contract. Provide reviewed equivalents of `auth.uid()` and `auth.jwt()` for the self-hosted install. The application also requires the tested fields in `auth.users` and `auth.sessions`, including `session_id` linkage and session timestamps.
- Use separate database migration, GoTrue and PostgREST login roles. The PostgREST login uses `NOINHERIT` and may switch to `anon`, `authenticated` and narrowly granted `service_role`. Do not reuse the disposable fixture's database trust configuration or superuser Auth role on the VPS. Verify ownership and positive and negative grants with the intended runtime roles.
- The standalone fixture verifies HS256 compatibility across GoTrue and PostgREST. Use a protected shared signing key, an authenticated GoTrue default group, the matching PostgREST role claim, and correct `sub`, `session_id` and expiry claims. A standalone gateway has no implicit translation for opaque Supabase platform API keys. For this topology, use a matching signed anon JWT for the browser and the server-side Auth public client, and a signed service-role JWT only in Deno. Keep the signer and service-role credential outside the static build.

### Configuration and external dependencies

| Component | Required setting names or equivalents |
| --- | --- |
| GoTrue | `GOTRUE_API_HOST`, `GOTRUE_API_PORT`, `API_EXTERNAL_URL`, `GOTRUE_DB_DRIVER`, `GOTRUE_DB_DATABASE_URL`, `GOTRUE_DB_NAMESPACE`, `GOTRUE_SITE_URL`, `GOTRUE_URI_ALLOW_LIST`, `GOTRUE_JWT_SECRET`, `GOTRUE_JWT_ADMIN_ROLES`, `GOTRUE_JWT_DEFAULT_GROUP_NAME`, `GOTRUE_JWT_EXP`, `GOTRUE_DISABLE_SIGNUP`. When recovery is approved, configure `GOTRUE_SMTP_HOST`, `GOTRUE_SMTP_PORT`, `GOTRUE_SMTP_USER`, `GOTRUE_SMTP_PASS`, `GOTRUE_SMTP_ADMIN_EMAIL` and the recovery template. |
| PostgREST | `PGRST_DB_URI`, `PGRST_DB_SCHEMAS`, `PGRST_DB_ANON_ROLE`, `PGRST_JWT_SECRET`. Set a connection pool sized for the VPS and a private listener. |
| Deno account handler | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NAMA_APP_URL`. Use the versioned import lock and include the shared account policy module. `SUPABASE_URL` must resolve to the compatible Auth and REST gateway. |
| Frontend | Commercial connection JSON containing `url`, `publishableKey` and approved `demonstration` mode. Only the public key belongs in generated HTML. |

Supabase Studio, Realtime, Storage, Analytics, image transformation, Supavisor and Kong can be omitted for this commercial path. GoTrue, REST and the account handler are the runtime contracts used by the app. A small reverse proxy replaces Kong's routing. Confirm exact origins, JWT headers and HTTPS from the deployed site. The commercial assistant's Chart and KPI answers do not require an external model. DNS and a trusted TLS certificate are needed for the public origin. SMTP is optional until email recovery is offered. Power BI is optional and requires a separately approved tenant, report and provider login. Registry access alone does not grant authorization at Power BI.

### Memory and next infrastructure package

| Component | Low-load planning estimate |
| --- | --- |
| Ubuntu, system services and filesystem headroom | 600–1,200 MiB |
| PostgreSQL with a modest connection pool | 384–768 MiB |
| GoTrue and PostgREST combined | 100–300 MiB |
| Deno and reverse proxy | 100–350 MiB |

The table gives estimates for the VPS. Spot process RSS during local fixture runs was about 30–32 MiB for GoTrue, 30–31 MiB for the PostgreSQL parent alone, and 58 MiB for Deno. PostgreSQL workers and cache are outside that parent reading. Docker memory output did not provide reliable per-service attribution and no PostgREST or proxy RSS is reported. Browser test processes are outside the VPS runtime.

The infrastructure package should pin images, establish the exact gateway and least-privilege database bootstrap, then measure per-service cgroup memory, total peak memory, swap and response time under parallel logins and KPI edits on the actual 4 GB machine. Gate the hosted demo on successful restore, HTTPS/JWT verification, explicit readiness flags and an operator walkthrough. Keep customer data and broad operational rollout behind separate authorization and hosted acceptance.

## Reproduce the release checks

From `presentation`, build with `npm run build`. Run `NAMA_PHASE4_EVIDENCE=test-results/e1-commercial bash scripts/check-commercial-rest.sh` to exercise the commercial artifacts and write desktop and mobile captures. With Deno installed, run `NAMA_PROVIDER_BROWSER=1 bash scripts/check-commercial-provider.sh` for the provider and mobile browser flow. Both runners use disposable databases and synthetic records. Their loopback gateway is a fixture for the route and JWT contracts. Hosted HTTPS, CORS, SMTP delivery and Power BI provider authorization need separate acceptance.

[Commercial deployment runbook](NAMA_COMMERCIAL_DEPLOYMENT_RUNBOOK.md)

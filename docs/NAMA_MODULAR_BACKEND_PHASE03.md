# NamaPlatform — Phase 3 backend entitlements and persistent KPI

## Executive summary and starting point

The clean starting branch was `feature/modular-core-infrastructure` at `884b86d328cd5ff1bcf2ba3fe5e37f6749d376b9`, with `0d02364` and `152a103` in its history. The application version remains `1.0.1`. [Phase 0](NAMA_MODULAR_ARCHITECTURE_ASSESSMENT.md) · [Phase 1](NAMA_MODULAR_CORE_PHASE01.md) · [Phase 2](NAMA_MODULAR_INDEPENDENCE_PHASE02.md)

The isolated commercial path now has durable KPI values, a protected policy publisher, and a database-controlled RPC allowlist. It can serve Chart/KPI and KPI-only configurations without transmitting Process or OKR data. The commercial topology currently supports KPI writes and selected reads. An all-modules commercial deployment still has gaps in workflow writes, resource-level adoption of legacy accounts, and integrations. Existing demo and Pages/Worker deployments retain their prior behavior. This is not a general commercial release.

## Verified baseline

| Area | Behavior at Phase 2 |
|---|---|
| Shared relational data | `schema.sql` defines a singleton organization, directory, process graph, KPI definitions with fallback `target_value`, and `kpi_measurements` with actuals and a writer FK to legacy `public.users`. Base SQL enables RLS. `kpi-org-links.sql` keeps department and position links separate from `process_kpis`. |
| Browser monitoring | KPI target revisions and actual revisions were kept under the organization-specific monitoring key in browser local storage. In-memory React state and sample JSON supplemented it. No session-storage authority or enterprise KPI writer was present. Card and report settings shared the same browser document. |
| Auth and authorization | Native Pages membership uses Auth users and `portal_memberships`. The demo project has its own snapshot, local/SSO lifecycle, position scope and active-session RPCs. The private legacy Worker uses an aggregate REST path with its own configured access. These modes do not form one interchangeable authorization system. |
| OKR and history | Legacy OKR lives in singleton JSON or browser storage, depending on deployment mode. Its KPIs, KRs and check-ins have separate meaning. The two differing synthetic KR values identified in Phase 2 remain reference observations. |
| Availability | Phase 1 validates entitlement input and calculates product/dependency availability. Phase 2 can consume a presentation hint. Previous database access paths had no common entitlement boundary. |

## Checkpoint 3A — Shared storage

The commercial browser reads an authenticated snapshot and sends definition, target and actual changes through named RPCs. It uses the existing KPI profile fields and measurement-period calculation. The writer API checks each update in a transaction. The current authorized sessions can retrieve the same definitions, ownership and history across devices.

| Relation | Purpose and constraints |
|---|---|
| `public.kpis`, `public.kpi_org_links` | Existing definition and directory ownership tables. Commercial writes validate organization-scoped unit or position references. They preserve existing KPI IDs, cross-module links, fallback target and additional ownership links. A definition edit uses the submitted timestamp as an optimistic concurrency check. The maintenance-only archive marker keeps history available and blocks profile and value edits. |
| `public.kpi_measurements` | Existing actual store reused by organization, KPI and interval. The migration adds current revision, modified timestamp and Auth actor. Legacy `recorded_by` stays in place. The actor check requires a legacy or Auth identity. |
| `nama_commercial.actual_revisions` | Append-only authored value history in normal RPC use. A historical legacy value is synthesized on reads until its first revision, when it is recorded with its original actor and timestamp. |
| `nama_commercial.kpi_targets`, `target_revisions` | One target header per explicit interval and append-only value/direction history. The composite FK scopes ownership. Original author and timestamp are retained in the first revision. Audit identities are stored in the database. The snapshot uses role labels for authors and omits private identity IDs. |

The writer locks the owning KPI before validating overlapping target intervals and advancing the expected revision. Finite values, bounded dates, known KPI IDs, actor validity and input lengths are enforced. Uniqueness and foreign keys protect the records. Concurrent edits return HTTP 409, and another write can occur after the caller refreshes. Legacy measurements with intervals remain stored and readable. The existing screen enters daily actuals and groups them into KPI cadence buckets. Achievement still uses the explicit target for a relevant date, then the existing KPI definition target. Optional KR comparisons are separate.

Commercial storage has no browser write fallback. The KPI browser key only holds card preferences and is distinct from the demo key. A failed write leaves input in the editor where the form remains mounted. A successful write followed by a failed refresh may already be committed. Reload to establish the authoritative state, and use the fresh revision before retrying.

### Historical reconciliation

Browser-owned records are never copied automatically. For a future cutover, export the matching organization monitoring document and verify KPI IDs, period bounds, actors and notes from an attributable source. Exclude synthetic measurements and separately review duplicate intervals and conflicting value provenance. Use the existing read-only `review-kpi-targets.mjs` to compare OKR records without assigning their values as KPI targets. The two Phase 2 discrepancies remain unresolved by design. An authorized operator should enter reviewed values with expected revisions, preserve the original export under the customer's retention policy, and compare totals against history. No bulk import route or automatic historical conversion is currently exposed.

## Checkpoint 3B — Trusted configuration

The operator runs `compile-commercial-policy.mjs` with the trusted deployment ID, organization UUID, expected generation and a server-owned configuration document. Its compiler calls the Phase 1 validator and resolver. It emits an operator SQL statement for the protected singleton record. No browser role can invoke publication or read its raw storage. The database atomically binds scope, checks expected generation, advances the new generation and stores only validated effective module availability and metadata. The sensitive license reference is discarded. Future signature verification can run before compilation. There is no remote licensing dependency.

Commercial missing/invalid input compiles to an explicit unavailable publication for the requested deployment. Applying it replaces old availability with an empty projection. Wrong deployment or old generation is rejected. Legacy mode is an explicit operator instruction, and still retains the controlled RPC surface of a dedicated database. Original installations continue their existing transports without these opt-in migrations. An I/O failure in the compiler produces an unavailable publication. If the operator cannot reach the database or apply the SQL, the previous committed policy still governs. Urgent revocation requires restricting ingress until the transaction succeeds.

Organization activation and customer entitlement remain separate fields validated by the registry. Organization administrators can request changes through the operator process. This checkpoint does not expose a self-service entitlement editor. Member privileges never confer purchases.

## Checkpoint 3C — Enforcement and deployment boundaries

The new PostgREST path resolves the organization by verified Auth identity, current session, confirmed/unbanned account and matching membership. The API accepts no caller-supplied organization or actor ID. It uses the actual isolated single-organization model. SQL writers lock policy, membership and session rows before writes and recheck module availability. Role checks are separate. A viewer can read organization KPI data with the active module and existing membership but cannot manage it. The fixture verifies a nonmember, wrong session, or wrong deployment identity cannot gain access.

`03-rpc-boundary.sql` revokes inherited public/browser grants across tables, views, columns, sequences and routines before explicitly granting the three RPCs to authenticated users. Existing RLS rules remain installed. Privileged functions qualify object names and use an empty search path. Private schema access, data and functions are inaccessible to browser roles. The database owner and trusted service connections are privileged maintenance actors.

The scoped snapshot keeps the shared directory and strips disabled module rows server-side. Process reads require an available module and permitted process plus ancestors. Joined process relations require both endpoints to be visible. Process-linked KPI data requires KPI, Process and the matching accessible records. OKR requires both entitlement and the commercial admin's permission for the legacy singleton portfolio. It omits retired structured Process links and suppresses KPI attachments when KPI is unavailable. Deactivation neither deletes nor rewrites rows. Reactivation restores eligible readings and joins.

| Surface | Commercial behavior and evidence |
|---|---|
| KPI definitions, values, revisions and directory | Scoped authenticated snapshot and KPI writer/definition RPCs. Verified in PostgreSQL, actual PostgREST and Chromium. |
| Legacy REST resources, SQL tables, views, columns and snapshot RPCs | Browser grants removed in the dedicated commercial database. Tested with existing legacy-shaped fixtures and real PostgREST. Legacy deployments are separate and do not receive the cutover. |
| Raw snapshots and fallback | Commercial boot selects the protected RPC before any legacy path. It does not load fallback files. Snapshot/legacy grant and no-cache behavior tested. |
| Process, APQC, RACI/DOA and OKR | Snapshot filters disabled records before transmission. Commercial Process reads currently support membership plus public/restricted visibility. The legacy saved portfolio can be read by qualifying administrators. Commercial writes for these workspaces, tailored Process assignments, APQC mappings, and RACI/DOA matrix projections are outstanding. Legacy scope calculations and stored data are preserved in legacy deployments. |
| Core account organization operations | Native Supabase Auth and current membership are supported. Existing legacy account/SMTP suites pass. Commercial account administration and directory/settings mutation workflows are outside the current named RPC surface. |
| Worker and Supabase Edge integrations | The isolated commercial topology serves static assets, Auth and the approved PostgREST surface. It excludes the legacy Worker, legacy packaged snapshots and demo Edge Functions. An alternate gateway, shared project or deployed privileged Edge Function requires a separate integration review. |
| Namayar | The commercial app leaves the legacy assistant disconnected. The old ordinary demo adapter remains unchanged in its own project. A commercial retrieval service with categorized data, capability and resource checks is outstanding. |
| Namasaz | Commercial boot disables the legacy demo operation surface. There is no generic commercial mutation endpoint. Only KPI definition/record writes are available and enforce identity, entitlement, resource and revision. Routing other Namasaz operations through domain services remains outstanding. |
| Documents, training, storage and export/import | Scoped snapshot can return eligible document metadata and reference rows. It withholds file paths/URLs. The commercial topology exposes no legacy document service, bucket, export, import or job endpoint. Provider-side permissions are needed before enabling private files or external training links. |
| Power BI | Commercial UI exposes no browser/demo report registry entries. There is no authenticated commercial report registry or embed token integration in this checkpoint. An externally distributed URL must be authorized or revoked at the provider. |
| Cache and refresh | Every RPC reads current committed authorization. Snapshot response sets `Cache-Control: no-store, private`. The client disables HTTP caching, drops payload on failed revalidation, refreshes on focus and every 15 seconds while signed in, and replaces data when generation changes. Session change clears prior commercial state. Commercial draft preferences use separate keys. A previously delivered payload cannot be withdrawn from a user or screenshot. |

### Installation order and rollback

Use a dedicated database with Supabase-compatible `auth.users` and `auth.sessions`, the base `schema.sql` and `security.sql`, then membership and ownership scripts `portal/pages-auth.sql` and `portal/kpi-org-links.sql`. Apply optional directory/contact SQL before cutover. Apply `supabase/commercial/01-kpi-storage.sql`, `02-entitlements.sql`, and `03-rpc-boundary.sql` in order after the last legacy grant. The cutover is explicit and must not enter the ordinary demo migration stream. Provision the private deployment row bound to the target organization and provision memberships through the trusted operator. Review all schemas exposed by the intended gateway and avoid publishing separate privileged legacy endpoints against the commercial DB.

`npm run build` builds the existing assets. `node scripts/build-commercial-pages.mjs CONNECTION.json` prepares a separate ignored static artifact. The connection file contains `url` and a browser `publishableKey` for the isolated Auth/PostgREST gateway. Only the commercial artifact connects to the commercial path. Serve HTML with no-store and fingerprinted asset files with ordinary static caching. Operator activity and project publication require separate authorization.

To roll back commercial frontend changes, restore a compatible secured build or remove ingress while retaining all persistent rows and the RPC restrictions. Keep a database backup of the measurement, target, audit, and policy tables. Do not reconnect an unrestricted legacy application or restore older open grants against restricted data. If a revision was wrong, publish a corrected generation from the verified configuration. The additive storage schema and existing domain rows support recovery without dropping data.

## Phase 4 prerequisites and decisions

Consume verified availability and generation in navigation, dashboard and route guards. Test mobile/RTL layouts and reflow after modules are removed. Establish the approved release topology and finish any missing commercial authorizations needed for enabled workflows before public release. The product owner must decide the supported legacy-to-commercial migration path, which commercial Process/OKR and account actions E4U or future customers need, how to handle reviewed historical values and audit retention, and which report/provider access model to allow. Phase 4 has not started.

## Modified files

| Area | Paths |
|---|---|
| Commercial migrations | `presentation/supabase/commercial/01-kpi-storage.sql`, `02-entitlements.sql`, `03-rpc-boundary.sql` |
| Provider and static build | `presentation/server/entitlement-publication.ts`, `presentation/scripts/compile-commercial-policy.mjs`, `build-commercial-pages.mjs`, portal TypeScript config, root `.gitignore` |
| App integration | `portal/commercial-api.ts`, `auth.ts`, `api.ts`, `App.tsx`, `types.ts`, `KpiMonitoring.tsx`, `KpiTargetEditor.tsx`, `ManualKpiForm.tsx`, `DashboardWidgets.tsx`, `QuickLinks.tsx`, `demo-access.ts`, and OKR workspace/portfolio storage |
| Verification | `presentation/tests/commercial-*.sql`, `commercial-policy.test.mjs`, `commercial-rest.mjs`, fixtures under `tests/fixtures/commercial-*.sql`, and the two `scripts/check-commercial-*.sh` runners |

## Checkpoint 3D — Automated validation and acceptance

| Check | Result |
|---|---|
| TypeScript, artifact validation, production build and commercial artifact | Passed. The commercial artifact was prepared locally and checked separately from the legacy demo. |
| Route and tour coverage | Passed for 18 exact routes and four route families. |
| Node | 40 passed, including 38 existing tests and two operator policy tests. |
| Full legacy Playwright regression | 61 passed, with zero skipped, failed or flaky. |
| Deno account and SMTP | Check, lint and all five tests passed. |
| PostgreSQL 17 account/RLS and legacy database tests | Both original suites passed on separate disposable databases. |
| PostgreSQL 17 commercial suite | Storage, legacy actual preservation, archived KPI write denial, optimistic conflict handling, policy scope/generation, direct grants, separate user sessions, module deactivation and reactivation passed. |
| Real PostgREST and Chromium commercial acceptance | Passed with isolated test Auth tables and signed synthetic session tokens. The E4U path created a KPI, target and actual through browser forms. A viewer in a fresh browser context retrieved the records, and reload preserved them. An unauthorized pending write kept its draft and recorded no local value. One of two simultaneous edits won and the other returned 409. |
| Production or hosted smoke, live Auth provider recovery, reports and customer data imports | Unexecuted. The commercial route tests use an isolated Auth-compatible schema and signed fixture identities. This phase did not connect to a live environment. Commercial Power BI, Namasaz, and Namayar remain outstanding. |

The REST suite exercised missing, invalid, E4U, KPI-only, Chart-only, full-feature and explicit legacy configurations. In the full commercial fixture, authorized Process and OKR reads and preserved relationships were verified. Full commercial workspace write parity with legacy was not established. The old full-feature browser suite covers the original behavior. A foreign deployment publication, a user without membership and a mismatched session were rejected using the isolated schema. Cross-tenant use of a shared database is outside the singleton deployment model.

The storage checkpoint is commit `4664ef3`. Trusted policy publication is `91c70a3`. The commercial access boundary is `d9469ac`. Commercial validation and this report form the fourth checkpoint. Version `1.0.1`, RassanNama, customer and public deployments, and live databases remain unchanged.

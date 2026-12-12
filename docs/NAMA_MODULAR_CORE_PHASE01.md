# NamaPlatform — Phase 1 modular core infrastructure

## Scope and implementation

Phase 1 adds a typed module catalog, a versioned entitlement contract, a provider interface and a shared decision function. The production portal, Worker, Edge Functions, SQL, existing authorization and build entry points continue to run as before. The new library is exercised in development tests. The reference profiles are test fixtures and are outside the public build.

The starting branch was `work` at `de3de0eafa2a68ff770123458b2bfa9dc3375594`, version `1.0.1`. Its only working-tree change was the existing Phase 0 assessment. On `feature/modular-core-infrastructure`, commit `5c232ac` saved that report separately and established a clean implementation baseline. [Phase 0 assessment](NAMA_MODULAR_ARCHITECTURE_ASSESSMENT.md)

## Registry and dependency matrix

[`presentation/modular-core/registry.ts`](../presentation/modular-core/registry.ts) is the source of stable IDs and classifications. Each definition has a display label and a product availability flag. Optional metadata describes required dependencies, optional related modules/integrations, and future route and authorization bindings. The route and authorization bindings are descriptive. They do not dispatch routes, assign user permissions or change the current permission checks.

| Classification | IDs | Required dependencies |
|---|---|---|
| Shared core | `core.directory` (people, positions, departments, assignments), `core.settings`, `core.shell` | None |
| Shared core | `core.accounts` (authentication, lifecycle and user management), `core.access` | Accounts requires directory; access requires directory and accounts. |
| Shared core | `core.dashboard` | Shell |
| Commercial | `org_chart`, `kpi`, `okr` | Shared directory. Each can be configured independently at the policy level. |
| Commercial | `process` | Shared directory and `internal.process_access`. |
| Internal | `internal.process_access` | Core access. Classified separately from RACI and DOA workspaces, so disabling them does not remove their role in authorization. |
| Supplementary | `documents` | No required commercial module. Process-linked document records will still require Process access at the resource boundary. |
| Supplementary | `process.apqc`, `process.raci`, `process.doa`, `process.training` | Process |
| Supplementary | `okr.my_goals` | OKR |
| Integration and supplementary | `integration.power_bi`, `kpi.power_bi` | Power BI integration requires KPI; the reports capability requires the integration. |
| Integration and supplementary | `integration.namayar_remote`, `assistant.namayar` | Namayar requires shared directory. Remote AI and commercial data domains are optional. |
| Supplementary | `admin.namasaz` and `admin.namasaz.{org_chart,kpi,process,okr}` | Namasaz requires accounts. Each operation group requires Namasaz and its owning module. Callers must check the group and the action grant before exposing or executing operations. |
| Supplementary | `core.tours`, `core.feedback` | Shared shell |

Required dependencies form an acyclic graph. The registry rejects duplicate IDs, unknown required or optional references, required cycles and dependencies from shared core/internal entries to optional entries. Optional relationships, including KPI–Process links and KPI–OKR links, never activate modules. They can be mutual references.

The existing KPI monitoring code still calls `activeKpiTargets(loadPortfolio(data))` in `KpiMonitoring.tsx`. A successful KPI-only policy decision establishes dependency independence in the registry. Standalone KPI target behavior is a Phase 2 requirement.

## Entitlement schema and effective decision

The contract and resolver are in [`presentation/modular-core/entitlements.ts`](../presentation/modular-core/entitlements.ts). The configuration is a JSON-compatible record.

| Field | Contract |
|---|---|
| `schemaVersion` | Literal `1`. |
| `deploymentId`, `organizationId` | Nonempty, trimmed identifiers, both matching the trusted context. |
| `revision` | Nonempty, trimmed opaque string. The provider should issue a new value when effective policy changes. Revision comparison, persistence and cache invalidation remain caller responsibilities. |
| `entitledModules` | Purchased commercial IDs. |
| `enabledModules` | Organization activation list. Must be a subset of purchased modules. |
| `enabledCapabilities`, `enabledIntegrations` | Explicit allowlists, each with its own registry classification. Required dependencies must be effective. Use empty arrays to disable all entries in a list. |
| `license.reference` | Optional opaque reference for a future licensing implementation. It confers no rights and has no validation or expiry semantics in Phase 1. |

Configuration parsing reports structured codes for missing or malformed input, unsupported versions, mismatched scope, unknown or misclassified IDs, duplicate entries, unavailable product entries, organization activation outside purchase and missing required dependencies. Unknown fields are rejected, including a mode supplied in the configuration payload. Invalid trusted context and provider failures have explicit outcomes. Provider exception text and raw configuration are excluded from diagnostics.

`resolveEntitlements(context, provider)` returns a policy with revision, status, diagnostics, `availability(id)` and `access(id, userAuthorized)`:

1. The selected ID and its required dependencies must be available in the product.
2. A commercial module must be both purchased and enabled for the organization. Supplementary capabilities and integrations each require their own explicit configuration and all of their required dependencies.
3. The caller evaluates the existing permission for the current user, action and resource. `access` combines the capability decision and that permission. The library never derives a user grant from the deployment configuration.
4. Invalid or unavailable commercial configuration denies commercial modules, supplementary capabilities and integrations. Core and internal services retain their separate product and user checks. No optional entry is implicitly restored.
5. The policy is a point-in-time evaluation of copied configuration fields. Resolving a changed revision produces a new policy. Deactivation and reactivation do not read, edit or delete organizational data.

### Reference profiles

The complete typed examples are in [`presentation/tests/fixtures/entitlement-profiles.ts`](../presentation/tests/fixtures/entitlement-profiles.ts).

| Field | Full-feature example | E4U example |
|---|---|---|
| Schema and revision | `1`, `"1"` | `1`, `"1"` |
| Deployment and organization | `fixture-full`, `fixture-full-org` | `fixture-e4u`, `fixture-e4u-org` |
| Entitled and enabled modules | `org_chart`, `kpi`, `process`, `okr` | `org_chart`, `kpi` |
| Enabled supplementary capabilities | All registered supplementary capabilities | Namayar, Namasaz with Chart/KPI operation groups, Power BI reports, tours and demo feedback |
| Enabled integrations | Power BI and Namayar remote model | Power BI |
| Shared services | Available subject to existing permissions | Available subject to existing permissions |

E4U leaves Documents, APQC, customer-facing RACI/DOA, Process training, My Objectives and Namasaz Process/OKR operation groups absent from the capability allowlist. Namayar's remote model integration is omitted from the fixture. The profile makes report and assistant capabilities eligible for future enforcement. Actual report authorization and assistant retrieval continue to require their own user and resource checks.

## Provider, trust boundary and compatibility

The intended call site is a trusted service. The service derives the deployment ID from runtime configuration and the organization ID from verified identity and membership, then supplies a server-owned `EntitlementProvider.load(scope)`. The provider returns the combined purchased set, organization settings and integration availability for that exact scope. A future adapter can use a server-managed configuration store. Customer purchase writes require deployment-operator authority; organization administrators may narrow organization activation, with every update validated against the trusted purchasing record. The provider in the tests is an isolated in-memory implementation.

`mode: 'legacy'` is an explicit choice on the trusted context for existing deployments without commercial policy. It retains product-available entries subject to their dependencies and existing user authorization. It is never inferred from invalid, missing or rejected commercial configuration. Existing runtime entry points continue through their current paths during Phase 1. The full-feature fixture validates the catalog, and the unchanged browser suite verifies current application compatibility.

Client data, browser storage, user-supplied scope and embedded build configuration must not serve as authority. Only the server-side policy may be used for backend decisions. A future browser projection should receive the minimal effective result and revision. If enforcement uses a cached policy, it must handle changes and downgrades explicitly. No production provider or enforcement middleware is wired in this phase.

## Outstanding enforcement and Phase 2 prerequisites

| Area | Future enforcement |
|---|---|
| REST and Worker APIs | Resolve trusted deployment and identity, then require feature plus existing resource authorization on reads and writes. Cover direct Supabase REST and all supported Worker modes. |
| Snapshots and fallbacks | Apply tenant, user and module filtering before serialization. Cover viewer/admin/personal paths, direct reads, legacy fallback and joined records. |
| Database and RLS | Verify grants and policies on tables, views and functions with isolated two-tenant fixtures. Existing permissive policies and privileged helpers need explicit review. |
| Backend functions | Apply the same decision at Edge/Worker/RPC or job boundaries where entitled data is read, mutated or delivered. Use existing authorization adapters, including report and OKR permission checks. |
| Namayar, Namasaz and reports | Filter retrieval, prompts, tools, links and drafts before use. Validate Namasaz operation grants at write time. Require report-level authorization and provider-side embed controls. |
| Cached results | Scope by deployment, organization, revision and user permissions. Invalidate disabled results and pending actions on downgrade; use current policy when replaying links or queued work. |

Phase 2 should start by inventorying existing OKR-linked KPI targets and their period, effective-date and history behavior. Introduce a KPI-owned target read interface that survives OKR being disabled, preserve existing KPI–OKR relationships, and compare the old and new results for equivalent periods before changing persistence. Confirm target ownership, precedence for multiple goals and historical migration rules with the product owner. Continue using the shared directory for Chart-independent KPI and account workflows. No KPI target storage, historical rows or OKR behavior changed in Phase 1.

Commercial rollout, UI and integration filtering, signed/offline licenses, and customer deployments remain future phases.

## Files and rollback

| File | Change |
|---|---|
| `presentation/modular-core/registry.ts` | Registry, typed IDs and dependency validation |
| `presentation/modular-core/entitlements.ts` | Schema, provider interface and policy evaluator |
| `presentation/portal/tsconfig.json` | Includes modular files and typed test profiles in the existing TypeScript check |
| `presentation/tests/fixtures/entitlement-profiles.ts` | Full-feature and E4U example configurations |
| `presentation/tests/modular-core.test.mjs` | Node unit and provider integration tests under the existing runner |
| `docs/NAMA_MODULAR_CORE_PHASE01.md` | Implementation and validation report |
| `docs/NAMA_MODULAR_ARCHITECTURE_ASSESSMENT.md` | Existing Phase 0 assessment committed as its own baseline |

To roll back on the development branch, revert the Phase 1 documentation and implementation commits in reverse order. Retain the Phase 0 baseline commit. No migration, data restore, environment variable change or deployment rollback is required.

## Test results

| Validation | Result |
|---|---|
| `npm run typecheck` | Passed, including the module policy and typed fixtures. |
| `npm test` | 31 passed, comprising 29 new module tests and two existing account-policy tests. No failures or skips. |
| `npm run build` | Passed. Worker artifact validation passed, and the public entry asset names match the Phase 0 build. |
| `node scripts/check-route-coverage.mjs` | Passed for 18 exact routes and four route families, including existing tour coverage. |
| `NAMA_CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e` | 57 passed, zero skipped, failed or flaky. |
| Deno `2.9.6` account checks, lint and tests | Passed. Five account/SMTP tests passed, including authorization and transport validation. |
| `bash scripts/check-account-database.sh` | Passed in a disposable PostgreSQL 17 container with networking disabled. Uses the repository account lifecycle and RLS assertions. |
| Legacy `node scripts/test-database.mjs` | Blocked before assertions by `ENOENT: demo-data.sql`. The checkout and reachable history contain no such seed; the available demo seed script produces SQLite data. Existing assertions were left intact. |
| Hosted post-deployment smoke | Outside scope. No deployment or live database connection was made. |

No E4U project, public deployment, production environment or RassanNama change was made. The application version remains `1.0.1`.

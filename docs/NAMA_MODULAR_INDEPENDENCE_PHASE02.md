# NamaPlatform — Phase 2 module independence and standalone KPI

## Executive summary and baseline

The starting branch was `feature/modular-core-infrastructure`, clean at `623fe0df4c0394158076c3f2a7ca0c5bcef7ffb1`. Its ancestors include `5c232ac` and `65ecfae`. The app version is `1.0.1`. [Phase 0 assessment](NAMA_MODULAR_ARCHITECTURE_ASSESSMENT.md) · [Phase 1 implementation](NAMA_MODULAR_CORE_PHASE01.md)

## Verified previous KPI target architecture

| Surface | Phase 1 baseline |
|---|---|
| Definitions and shared ownership | `schema.sql` defines organization-scoped `kpis` with stable IDs, codes, cadence, direction and nullable `target_value`. `kpi_org_links` and `kpiOrganization` resolve department and position ownership using shared entities. `process_kpis` is a separate relationship and does not determine department or position ownership. The manual profile editor invoked the whole Namasaz registry, which loaded an OKR portfolio even to edit KPI fields. |
| Actual values and periods | `KpiMonitoring` stores dated actual-value revisions, cards and report configuration in the existing organization-keyed `nama-kpi-monitoring-v1:` browser document. `App.KPIList` reads the latest actual on the detail page. `kpi-periods.ts` groups by Jalali month, quarter and year, Saturday-based week or day. The chart selects the latest actual per period after date filtering. SQL `kpi_measurements` defines actual values keyed by KPI and date interval. The existing demo monitoring UI has no writer for that table. |
| Targets and achievement | Monitoring called `activeKpiTargets(loadPortfolio(data))`. The adapter selected active OKR cycles containing today's Tehran date, joined objectives and key results, and displayed distinct finite KR targets per KPI as chart-wide reference lines. It applied today's references across historical points and calculated no KPI achievement against them. `target_value` was preserved on profile edits and used in Namayar personal summaries, but monitoring did not use it as its own target. KPI readiness states in profiles indicate data readiness. They are separate from performance attainment. |
| OKR relationships | `nama_demo_okr` stores portfolio and initial JSON. The legacy browser variant uses a separate OKR storage key. `OkrWorkspace` and `okr/model.ts` hold optional KPI links, KR baseline/target/current, check-ins, weights, pacing and progress. Multiple KRs can reference the same KPI, including within one cycle or overlapping cycles. KR targets have their own units and intent. |
| Data transport, importing and reports | `api.ts` handles demo snapshot, live Pages, snapshot fallback and Worker paths. Its demo bootstrap read the portfolio and personal goals when allowed. `seed_demo.py` exports fixture JSON and SQLite, including baseline `target_value`. The OKR fixture is separate. There is no existing general customer target import/export flow in the monitored workspace. Power BI uses its existing report registry, report-permission checks and embed URLs separately from the monitoring calculation. |
| Existing coverage | The responsive suite covers KPI charts, dates, profile editing and Power BI. Modular tests cover product/profile eligibility. Account SQL tests validate authorization. The standalone legacy database script references a missing PostgreSQL seed. |

The direct target dependency was in `KpiMonitoring`, the indirect editor dependency in `ManualKpiForm` through Namasaz, and the optional data requests were in `loadDemo`. General shell navigation, search, dashboard/assistant surfaces and direct backend policy are separate work.

## Implemented target model and authoritative precedence

The existing KPI monitoring document gains an optional `targets` array. A record is owned by the KPI and identified by KPI ID plus an inclusive ISO date range. The existing measurement cadence determines the boundaries from a Jalali date selected by the operator. Ranges stay fixed if cadence later changes. Operators can correct the same saved interval through its history. A newly selected cadence interval that overlaps an existing record requires review. A correction appends value, minimum/maximum direction, actor and timestamp. Writes reject ambiguous ranges and stale revision counts. No target is needed to register or display an actual.

Monitoring resolves a single explicit KPI period record for the actual's date, then the definition's existing `target_value` for dates with no period record. A conflicting pair of period records has no effective target until review. The date-filtered dashboard still uses the latest actual in each displayed measurement period. Historical lists display actual revisions separately from target revisions. Achievement uses the latest target revision for the period, with an inclusive minimum or maximum comparison. It shows a ratio when meaningful (actual ÷ target for minimum and target ÷ actual for maximum), exact equality at 100%, and status only for other signed or zero cases where the ratio is undefined. A definition target with unspecified or range direction is displayable without an achievement assertion. KPI data readiness is separate.

The KPI workspace can create and edit definitions using the same profile operations as Namasaz, including department/position ownership. It manages target history in a dialog, and shows period targets and performance in chart details and actual history. The demo target writer uses the existing verified demo-admin session and accessible KPI list. Viewers can inspect history without write controls.

The existing KR comparison lines still appear in the full-feature KPI dashboard when OKR is available and the user may view it. `App` supplies those comparisons as optional display data. They do not determine KPI achievement or get saved as KPI targets. Neither KPI profile editing nor target storage loads an OKR portfolio. OKR retains its independently editable targets, weighted progress, manual key results and existing KPI links.

## Historical review, migration and recovery

There is no production SQL migration. Existing `kpis.target_value`, SQL measurement rows, process links, browser actuals and OKR portfolios remain in their current stores. The browser evolution is additive. A document without `targets` reads as having no dated targets, and a sample-series refresh explicitly retains previously stored targets alongside real actual revisions. Repeated reads do not import new targets. The existing organization-specific storage key is unchanged.

Run the read-only review on **same-organization, locally obtained** KPI snapshot and OKR portfolio exports, with an optional existing monitoring document.

```bash
cd presentation
node --import tsx scripts/review-kpi-targets.mjs data/nama-demo.json data/nama-okr.json
```

The report covers active and historical cycles and retains each source KR, objective, cycle and date range as separate evidence. It flags missing KPI/cycle information, overlapping KRs (including equal targets), conflicting values, unlike units, and differences from overlapping KPI targets or the definition baseline. Evidence is not automatically promoted into KPI records. An owner must confirm meaning, direction, unit and exact KPI period before entering any target from the legacy evidence. A valid KR can intentionally use a different number or cadence. Checked-in synthetic data produced nine references, two differences from the existing KPI definition target, and no writes. No customer data was used.

Back up the matching monitoring document before reverting or moving environments. For an application rollback, revert the Phase 2 commits in reverse order and keep the Phase 1 baseline. The older build ignores the added target field, so keep the export if the older monitoring implementation rewrites its sample data. To recover, restore the monitoring document to its original organization and browser context and reopen the Phase 2 build. No database rollback is needed. Browser storage is local and is not a shared transaction or a tenant-security boundary.

## Module interactions and deployment scope

Phase 1 IDs and required dependencies are unchanged. The new availability projection comes from the existing policy and is used only as a presentation hint. Existing entry points without a projection remain in compatibility mode. A supplied projection without OKR suppresses optional demo portfolio/My Goals requests and KPI KR comparisons. It neither grants permissions nor enables a module. Power BI remains available when the projection permits its capability and the existing user permission is satisfied.

KPI uses the shared directory whether Chart is available or not. Chart and Process still use shared positions, departments, people and assignments. Existing Process RACI/DOA rules continue to authorize Process access. The OKR model supports key results without a KPI ID. Process-specific relationships are kept in full and restricted configurations. They are never reassigned to departments or positions by the KPI target flow. Phase 3 must scope process-specific data and joins at the server. Phase 4 must hide disabled links, labels and routes in the sidebar, dashboard, mobile navigation, search and contextual actions.

KPI-only and E4U can exercise the independent KPI workflow on the existing demo transport, including actuals, historical achievement, shared ownership and authorized Power BI. Existing Pages viewer/private transports retain their previous catalog behavior. This phase deliberately uses the existing local monitoring store. Shared cross-device persistence, full commercial policy enforcement, hidden-module navigation, search and login promotion, assistant scoping and a publishable E4U experience are pending.

## Database test fixture and remaining security work

The legacy database script referenced `presentation/demo-data.sql`, absent from the checkout and reachable history. The existing seed tool exports SQLite and JSON and cannot populate the legacy PostgreSQL schema. The replacement is a dedicated SQL fixture for the actual assertions. It supplies the existing singleton organization, seven units (including the parent/child relation required for the attempted cycle), a process and a group. All existing permission, persistence and integrity assertions are unchanged. Production schema, migrations, RLS, account and service credentials were not edited.

**Phase 3 prerequisites.** Choose shared KPI persistence for the restricted production transport. Validate tenant identity, authorized KPI ownership, revision concurrency and durable history for every read/write path. Route target/actual operations and sanctioned imports through that trusted service. Enforce entitlements and existing user permissions in REST, Worker, snapshots, direct database/RLS, functions, caches and report/AI access. Protect against cross-organization reads and writes with isolated fixtures and preserve account and Process ownership behavior. Agree with the product owner on any manual reconciliation of legacy targets and on historical as-of revision reporting before a production import.

## Modified files

| Area | Files |
|---|---|
| Phase 1 integration | `presentation/modular-core/entitlements.ts`, `portal/api.ts`, `portal/types.ts`, `portal/App.tsx`, `portal/okr/portfolio-storage.ts` |
| KPI model and workspace | `portal/kpi-targets.ts`, `portal/KpiMonitoring.tsx`, `portal/KpiTargetEditor.tsx`, `portal/kpi-periods.ts`, `portal/JalaliDatePicker.tsx`, `portal/persian-dates.ts`, `portal/okr/persian-cycle-dates.ts` |
| Shared definition operations | `portal/ManualKpiForm.tsx`, `portal/kpi-profile-operations.ts`, `portal/demo-operation-fields.ts`, `portal/namasaz-operations.ts` |
| Historical analysis | `portal/okr/kpi-target-review.ts`, `presentation/scripts/review-kpi-targets.mjs` |
| Verification | `presentation/e2e/adaptive-layout.spec.mjs`, `presentation/tests/kpi-targets.test.mjs`, `presentation/scripts/test-database.mjs`, `presentation/tests/fixtures/legacy-database.sql` |
| Report | `docs/NAMA_MODULAR_INDEPENDENCE_PHASE02.md` |

Paths starting with `portal/` are relative to `presentation/`.

## Automated validation

| Check | Result |
|---|---|
| TypeScript and production build | Passed, including Worker artifact validation. |
| Route and tour coverage | Passed for 18 exact routes and four route families. |
| Node tests | 38 passed, comprising 29 Phase 1 modular tests, seven Phase 2 tests and two existing account-policy tests. |
| Playwright Chromium | 61 passed, including the 57 baseline tests and four new cases. Zero skipped, failed or flaky. |
| Deno account/SMTP | Check and lint passed. All five handler/SMTP tests passed. |
| PostgreSQL account lifecycle and RLS | Passed using the existing application SQL and assertions in a fresh PostgreSQL 17 container with networking disabled. |
| Legacy PostgreSQL database regression | Passed using the new fixture in a separate fresh PostgreSQL 17 container with networking disabled. The former missing seed blocker is resolved. |
| Historical import review | Read-only CLI passed on checked-in synthetic fixtures. Unit checks cover conflicts, deterministic repeatability and unchanged source data. |
| Hosted post-deployment smoke | Outside scope. This work used fixture-backed browser requests and disposable databases. |

The standalone KPI changes are in `0d02364a65c287f23cdc076e79610135a2445e17`. The legacy database fixture is in `152a10310d271460a86ad3871fa5828dbbe6592c`. Version `1.0.1`, RassanNama, customer and public deployments, and live databases remain unchanged.

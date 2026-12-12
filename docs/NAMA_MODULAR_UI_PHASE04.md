# NamaPlatform — Phase 4 Module-Aware Adaptive User Experience

## 1. Executive summary

Commercial NamaPlatform now builds its interface from the authenticated deployment snapshot. E4U presents Organizational Chart and KPI Management with shared account, directory and dashboard functions. Disabled modules disappear from navigation and contextual surfaces, and unsupported commercial workflows remain unavailable. Application version `1.0.1` and the established full-feature legacy experience are preserved. Phase 4 is an isolated acceptance checkpoint.

## 2. Starting architecture

The working tree was clean at `8b19ded58f0a92925cedae393ea1f05af2776c8d` on `feature/modular-core-infrastructure`. The Phase 3 baseline included `4664ef3`, `91c70a3`, `d9469ac` and `8b19ded`. Phase 3 introduced operator-owned policy publication, a scoped PostgreSQL snapshot and persistent KPI writes. Legacy deployments retain their own snapshot, account and service adapters. The central registry and entitlement projection are shared across phases.

## 3. Central frontend availability

`createAvailability` and `AvailabilityContext` expose deployment mode, module and capability entitlement, frontend adapter readiness, the authenticated role and applicable permissions, policy generation, validation status and refresh activity. The presentation selectors combine these inputs with route and record checks. Commercial optional adapters are explicitly registered when the frontend can support their workflows.

## 4. Trusted configuration integration

The commercial branch takes module flags and the policy generation from `nama_commercial_snapshot`. It validates the projection shape and the generation, and ignores local entitlement hints. During startup it uses the standard loading view. An authoritative empty projection leaves structural core available and presents a restricted status. Failed or stale responses remove the shell and return to the sign-in surface. Focus and a 15-second interval trigger revalidation while signed in. Concurrent refreshes accept only the latest request and reject a generation older than the last confirmed generation in the current organization. The policy refresh updates the dashboard and active route, and older shortcut destinations no longer render. Auth changes invalidate the old identity state. The interval is a revalidation mechanism, with no cross-session push guarantee.

## 5. Module-to-route mapping

| Destinations | Commercial requirement |
| --- | --- |
| `/dashboard`, `/login`, `/account` | Shared shell, authentication and account routing. |
| `/organization/chart` | `org_chart`, with directory records scoped by the existing snapshot. |
| `/kpis`, `/kpis?tab=profiles`, `/kpis/:id` | `kpi`. The requested profile must be present in the authorized snapshot. |
| `/kpis?tab=power-bi`, `/kpis/power-bi/:id` | `kpi.power_bi`. Commercial adapter pending. |
| `/architecture`, `/process-map`, `/processes`, `/processes/:id` | `process`. A requested process must be present as a process record. |
| `/process-governance/apqc`, `/process-governance/raci`, `/process-governance/doa` | Their registered supplementary capabilities. Commercial adapters pending. |
| `/okr`, `/okr/:id`, `/okr/objective/:id` | `okr` and an authorized portfolio. Requested objectives must be present. The legacy monitoring tab is unavailable in commercial mode. |
| `/documents` | `documents`. Commercial adapter pending. |
| `/admin`, `/settings` | Authorized administration and settings. |
| `/admin/users`, `/admin/access`, `/namasaz` | Commercial workflows pending. |

The guards distinguish configuration loading or failure, missing entitlement, missing operational adapter, insufficient user authority, unavailable records and invalid routes. A denied protected destination is replaced by Dashboard after sign-in, without mounting the protected workspace. Shared links check the same decision before exposing a destination or preloading its workspace. Backend scopes and write authorization remain decisive.

## 6. Desktop navigation

The sidebar filters primary destinations through a common menu definition. Settings and administration links follow permissions, and the footer, account menu and active states follow the available sections. The shared links apply the route guard in workspace tabs, contextual actions and breadcrumbs.

## 7. Mobile navigation

Commercial bottom navigation calculates its columns from the visible items, with no slots for removed modules. The account sheet filters its actions. The mobile header keeps the Nama wordmark and shows the organization logo when one is configured. Mobile retains its existing treatment of tours and Namayar.

## 8. Dashboard composition

The adaptive dashboard reflows the visible workspace cards. The cards summarize returned directory and KPI records. The KPI summary shows linked department and position counts and calculated attainment for the latest comparable measurements, using the existing KPI target resolver. Quick links and recent visits render only eligible destinations. Search and the dashboard date remain shared. The legacy dashboard preserves its slideshow, personal goals, shortcuts, recents and report behavior.

## 9. Organizational Chart

Positions and departments link to KPIs from the authorized snapshot. People, assignments, avatars, position groupings, horizontal and vertical layouts, zoom, panning and fit remain in the established chart. When disabled, related KPI or Process tabs, links and analysis options disappear. Commercial directory administration controls require an operational write adapter.

## 10. KPI workspace

Authorized users can browse KPI profiles and dashboard cards. Administrator KPI definitions, period targets and actual values use the existing persistent commercial RPCs, with backend revision and authorization checks. Position and department links use shared directory entities even in KPI-only mode. Hiding Process and OKR removes unavailable cross-workspace links while retaining stored historical relationships. Dashboard charts, native target calculations and historical revisions remain available.

## 11. Process and OKR

Commercial Process exposes the authorized architecture, map and profiles, with cross-module sections gated by availability. Commercial OKR exposes the authorized read-only portfolio and hides references to unavailable KPIs. Existing manual key results remain readable independently of KPI. Commercial Process and OKR editing and wider portfolio permissions remain Phase 3 release blockers. Legacy editing and historical data keep their existing adapters.

## 12. Login and public content

The commercial login keeps the existing account form and password controls. Migration `04-public-capabilities.sql` serves a no-store, anonymous projection of ready chart and KPI capability identifiers for the configured deployment. It exposes no customer records, organization identity, user data or policy metadata. Failure or absence of that projection leaves the account form visible without a slideshow. Login revalidates the public projection on focus and at a 15-second interval. The legacy login retains its four promotional slides and account workflow.

## 13. Administration

The commercial admin hub exposes read-only organization identity and KPI management to the authorized administrator. The KPI link requires operational KPI access. Commercial user administration, permissions assignment, imports, report configuration and product-owner entitlement controls are outside the current operational surface. Existing legacy account and settings workflows stay available.

## 14. Personal workspace

The authenticated account menu and shared organizational profiles remain available. Authorized KPI performance is shown on chart positions, departments and KPI profiles. Commercial personal identity-to-assignment and goals projections are pending, so the dashboard does not infer a user's responsibilities from their email or show a blank My Objectives panel. The existing legacy personal experience is retained.

## 15. Tours and contextual help

Commercial tours use workspace-specific copy and the existing step-target visibility checks. Unavailable links, steps and examples are omitted. Full-feature legacy tours retain their content. The mobile tour launcher stays absent. AI-generated help depends on the later commercial retrieval integration.

## 16. Search, notifications and contextual links

Dashboard search, recents and shortcut targets resolve against the authorized snapshot and route policy. The shortcut editor offers available internal destinations in commercial mode. Commercial feedback notes use organization-and-user-specific browser storage and filter their history and exports through the route policy. The existing legacy feedback store retains its format. A future remote search or notification adapter will require the same capability, identity and resource enforcement at its source.

## 17. Commercial readiness

Entitlement, backend authorization and frontend adapter readiness are independent inputs. Namayar, Namasaz, Power BI, Documents, APQC, RACI, DOA and related unsupported adapters are withheld in commercial mode. Existing working legacy features remain available. Each future commercial adapter must establish trusted readiness and scoped server authorization before it becomes visible. Power BI additionally requires report-host authorization.

## 18. Responsive and RTL validation

Browser checks exercise widths of 320, 390, 760, 820, 1024, 1366, 1500 and 2560 CSS pixels with height-specific fixtures. They verify RTL direction, document overflow, workspace counts and dynamic bottom-navigation columns. The existing full-feature suite covers Surface-sized viewports, mobile account navigation, table scrolling, chart fit, viewport changes and dense workspace layouts. Commercial recents now size to their content and the dashboard exposes the KPI summary without a blank placeholder for shortcuts. The mobile dashboard keeps its feedback buttons in the content flow so they clear the shortcut action.

## 19. Browser screenshots

All captures use actual Chromium rendering at 100% browser zoom, CSS scale 1, and isolated synthetic fixtures. Standard captures are 1440 × 900 on desktop and 390 × 844 on mobile. Filenames include the actual dimensions. Playwright writes these ignored review artifacts under `presentation/test-results`.

| Profile | Directory and captures |
| --- | --- |
| Full-feature legacy | `phase04-legacy/adaptive-layout-full-feature-Phase-4-visual-acceptance/` contains `full-login`, `full-dashboard-navigation`, `full-chart`, `full-kpi`, `full-administration`, `full-mobile-dashboard-navigation` and `full-mobile-menu`. |
| E4U commercial | `phase04-commercial/` contains `e4u-login`, `e4u-dashboard-navigation`, `e4u-chart`, `e4u-position-indicators`, `e4u-kpi-dashboard`, `e4u-kpi-inventory`, `e4u-kpi-target`, `e4u-kpi-actual`, `e4u-administration`, `e4u-mobile-dashboard-navigation` and `e4u-mobile-menu`. |
| Additional commercial profiles | `phase04-commercial/` contains `chart-only-dashboard`, `chart-only-position`, `kpi-only-dashboard`, `kpi-only-workspace`, `process-only-dashboard`, `process-only-workspace`, `okr-only-dashboard`, `okr-only-workspace` and `core-only-dashboard`. |

To regenerate from `presentation`, run `npm run build`, then `NAMA_CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e -- --output=test-results/phase04-legacy` and `NAMA_PHASE4_EVIDENCE=test-results/phase04-commercial bash scripts/check-commercial-rest.sh`. Use the installed Chromium path for the workspace. The consolidated review archive is `presentation/test-results/phase04-browser-evidence.zip`.

## 20. Full-feature compatibility

The legacy browser suite covers all four workspaces, avatars, full login and dashboard content, chart navigation and fit, account operations, tours, Namayar, Namasaz, Power BI and desktop/mobile navigation. The all-four commercial fixture independently exercises authorized read visibility, with the established commercial workflow limits still in effect.

## 21. E4U isolated acceptance

The fixture confirms Chart and KPI as the two visible optional workspaces. An administrator creates a position-linked KPI, records a periodic target of 120 and an actual of 132, and inspects the result on a fresh authorized viewer session. Reload preserves the records. The chart position opens its associated KPI. Department-linked KPI and shared directory scope remain available. Deactivating KPI removes its navigation and redirects its active workspace after refresh. A denied pending submission keeps its form input and writes no revision. Search, the tour, admin access and login adapt to the same deployment policy.

## 22. Automated validation

| Check | Isolated result |
| --- | --- |
| TypeScript, artifact build and route validation | Passed. Route coverage checked 18 exact routes and four route families. The commercial package was also built with fixture configuration and checked for packaged snapshots. |
| Node | 43 passed. |
| Legacy Playwright | 62 passed, including the Phase 4 screenshots. |
| Deno account service | Type check, lint and all 5 tests passed. |
| PostgreSQL account/RLS and legacy database tests | Passed in separate disposable databases. |
| PostgreSQL commercial access | Passed, including policy publication, revision history and membership-scoped data. |
| Real PostgREST and Chromium | Passed against disposable PostgreSQL 17 and a loopback-only gateway, using signed fixture sessions. Covers profile changes, readiness, route attempts, stale and failed refresh, the public projection, concurrent and denied writes and persistence. |

Hosted smoke, real Auth provider setup and recovery, provider-side report access and customer deployment acceptance were outside the isolated run. The browser evidence uses synthetic data and fixture sign-in sessions for authenticated scenarios.

## 23. Modified files

- Availability and integration in `presentation/portal/availability.ts`, `AvailabilityContext.ts`, `commercial-api.ts`, `ui.tsx` and `App.tsx`.
- Navigation and dashboard in `navigation.ts`, `Shell.tsx`, `mobile.tsx`, `AccountMenuActions.tsx`, `DashboardWidgets.tsx`, `QuickLinks.tsx` and `quick-links.css` under `presentation/portal`.
- Workspaces and presentation in `Chart.tsx`, `KpiMonitoring.tsx`, `ProcessDetail.tsx`, `ProcessMap.tsx`, `okr/OkrWorkspace.tsx`, `Login.tsx`, `CommercialLogin.tsx`, `demo-login.css`, `GuidedTour.tsx`, `tour-steps.ts` and `main.tsx` under `presentation/portal`, and `Feedback.tsx` and `feedback.css` under `presentation/feedback`.
- Public projection in `presentation/supabase/commercial/04-public-capabilities.sql`.
- Validation in `presentation/tests/frontend-availability.test.mjs`, `presentation/tests/commercial-rest.mjs`, `presentation/tests/fixtures/commercial-access.sql` and `presentation/e2e/adaptive-layout.spec.mjs`.

## 24. Known limitations

Commercial Process and authorized OKR are read-only. Commercial directory editing, per-person performance projection and fully scoped account/recovery administration remain outstanding. External reports and AI services require commercial adapters. The legacy regression covers its existing operational features. This phase did not connect to any live deployment, production database or real customer account.

## 25. Release-blocker register

| Open item from Phase 3 | Classification | Acceptance needed |
| --- | --- | --- |
| Complete commercial account administration and recovery | Required before E4U production deployment | Validate scoped administration, sign-in, recovery and session lifecycle with a real provider. Provision synthetic accounts independently for a demonstration. |
| Commercial Process editing | Not applicable to the current E4U scope | Required before full-feature commercial release. Implement and verify scoped mutations and resource access. |
| Commercial OKR editing | Not applicable to the current E4U scope | Required before full-feature commercial release. Implement scoped portfolio writes and preserve history and optional links. |
| Namayar commercial service integration | Not applicable to the current E4U scope | Required before full-feature commercial release. Scope retrieval and AI help to allowed data and roles. |
| Namasaz commercial service integration | Not applicable to the current E4U scope | Required before full-feature commercial release. Route operations through authorized domain services. |
| Power BI commercial registry and external authorization | Not applicable to the current E4U scope | Required before full-feature commercial release. Provision a scoped registry and validate provider-side authorization. |
| Hosted environment smoke testing | Required before E4U demonstration | Validate the approved hosted demonstration candidate with synthetic data before showing that hosted environment. Local isolated acceptance is complete. |
| Actual deployment acceptance testing | Required before E4U production deployment | Exercise the configured deployment, identity, persistence, release version and role matrix after approved provisioning. |

## 26. Rollback

Revert the Phase 4 commits in reverse order on the development branch to restore the Phase 3 frontend. Keep the Phase 3 database grants, policy and KPI storage in place. A Phase 3 frontend ignores the optional public projection. If the optional endpoint must also be retired on an approved target, first revert the frontend that uses it, then drop `public.nama_commercial_public_modules()` through a reviewed database migration. Retain the shared schema grants used by existing APIs.

## 27. Phase 5 prerequisites

Start with the hosted test plan and the account lifecycle acceptance matrix. Define the scope and readiness contract for each commercial adapter before enabling its user interface. Apply the same authenticated policy and resource requirements to assistant retrieval, authorized Namasaz domain operations and Power BI provider authorization. Run the existing E4U and full-feature suites against each new adapter boundary. Phase 5 was not started.

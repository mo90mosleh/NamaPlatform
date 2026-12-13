# NamaPlatform — Phase 5 commercial integrations and E4U readiness

## 1. Executive summary

Phase 5 extends the isolated commercial path for E4U. It adds person-linked account administration, live Chart/KPI answers in Namayar, confirmed commercial Namasaz writes, and an optional Power BI registry. The application version remains `1.0.1`. The workspace started clean on `feature/modular-core-infrastructure` at `36c1e64`, after `3b034ed`, `6eeb140`, and `4282e6a`. Hosted, production and public demonstration deployments remain outside this checkpoint. [Deployment runbook](NAMA_COMMERCIAL_DEPLOYMENT_RUNBOOK.md)

## 2. Commercial account lifecycle

A managed account binds an Auth user to an existing organization-scoped person with a unique normalized username. It starts inactive and receives the viewer role. The administrator can activate or deactivate it and grant Chart, KPI and eligible report access. Operator-owned entitlements cap those grants. Ordinary account administrators cannot create commercial owner privileges. Existing operator-provisioned accounts and their Phase 4 role scopes remain supported.

The Deno account handler handles username or email sign-in, person-linked provisioning, and self-service or authorized administrator password changes. It reuses the established password rules and requires the current password for a self-service change. The existing provider client handles logout. Deactivation invalidates existing sessions in the database, and reactivation requires a freshly issued session. An active viewer's grants are evaluated by each subsequent snapshot. Recovery uses the native provider's approved SMTP and verification settings with separate public readiness. Ordinary sign-in does not require mail.

## 3. Authentication provider validation

The Phase 3 and Phase 4 PostgreSQL/Chromium fixture keeps signed test identities to isolate policy and data-path assertions. The Phase 5 provider runner uses actual GoTrue 2.184.0 and PostgREST against disposable PostgreSQL 17, with the application account handler running in local Deno. It verifies provision, activation, username login, active-session grant updates, self-service and administrator password changes, one-time recovery token processing and session revocation. A real SMTP relay and emailed recovery delivery remain hosted acceptance steps. AD and SSO are deferred.

## 4. Namayar commercial architecture

Commercial Namayar reuses the existing launcher, avatar, streaming panel layout, conversation surface and shared KPI calculations. The commercial mode maps supported Persian questions to fixed retrieval domains. A named database call reevaluates session membership, capability and current permissions, then serves only the projection for Chart, KPI, personal assignments or product help. The browser formats the response and shared links apply the centralized route guard. It sends neither free-form prompts nor past conversation turns to an external model.

The legacy adapter keeps its existing Gemini configuration and Supabase function for authorized online demo flows, plus its existing local knowledge fallback. The repository also contains a separate Groq test adapter and shared guide content. Those service endpoints and model credentials are separate from E4U. The commercial mode has no provider model setting, secret, quota, online model dependency or external model failure fallback. For a customer-hosted environment with approved AI egress, any future remote model adapter requires its own data-minimization, prompt/egress, provider, retention and authorization acceptance. With no AI egress, the commercial read-only mode can run alongside Chart and KPI with no model server.

## 5. Namayar security controls

Retrieval takes no caller-provided identity, organization, SQL or endpoint. The backend derives the user and deployment from the verified session, gates each fixed domain and strips contact information and measurement notes from its assistant projections. Personal results derive from the signed-in person's own assignments and their position-linked KPIs. Process and OKR do not appear in supported retrieval domains. Text from records is rendered as inert text and never becomes a model instruction, tool call or navigation URL. A stable error message handles unavailable services. Permission and policy updates remove stale client replies when visibility changes. Links remain subject to the route policy.

## 6. Supported E4U questions

Questions can cover department and position structure, reporting relationships, permitted employee display names, a department or position's KPI definitions, calculation formula, measurement frequency, periodic targets, actual values, attainment and recent history. A linked account can ask for its position and corresponding authorized KPIs. Product help points to the available workspaces, guide, inventory and period entry. The commercial answer engine is deterministic and does not provide free-form general question answering.

## 7. Namasaz capability inventory

| Operation | Domain | Authorization and state |
| --- | --- | --- |
| Define a department | Chart | Admin, Chart and Namasaz Chart capability, verified readiness, confirmed persistent write. |
| Define or edit a position | Chart | Same gate, scoped department and reporting hierarchy, cycle check and current edit revision. |
| Define or edit a KPI | KPI | Admin, KPI and Namasaz KPI capability, verified readiness, existing validated definition writer and revision. |
| KPI chart card preferences | KPI | Existing KPI workspace preferences remain available. No commercial Namasaz operation for local-only preferences. |
| Process creation, profiles and architecture groups | Process | Legacy only. |
| Goals and key results | OKR | Legacy only. |

## 8. Namasaz commercial security

A typed operation list drives the UI. The confirmation view displays the prepared values. An authenticated RPC locks the deployment, checks administrator access, module entitlement, readiness and generation, and validates data before writing. Position edits also compare the submitted prior state and prevent reporting cycles. KPI edits call the existing writer with its optimistic revision and organization ownership validation. No Process or OKR mutation is accepted. Commercial writes do not use legacy local storage or an external model. Organization settings use a separate admin-only RPC for name, display name and brand color.

## 9. Power BI registry

The operator can register approved workspace/report UUIDs per deployment and grant report access per viewer. A report appears only if KPI, its supplementary capability and the Power BI integration are eligible, readiness is published, and the user is authorized for an enabled report. The registry produces organizational HTTPS embeds. It does not accept Publish-to-web tokens, third-party iframe URLs or customer-supplied secrets. Power BI enforces account, license, tenant, workspace and report access independently. No hosted report was provisioned or verified.

## 10. Search and contextual navigation

The dashboard indexes the current authenticated snapshot and filters destinations through the Phase 4 route guard. Department and position metadata, authorized people, KPI definitions and enabled report links use the same permission source as the workspaces. Revalidation replaces results and routes when operator or user permissions change. Disabled Process and OKR records remain absent in E4U. The commercial path makes no remote search or legacy preference calls.

## 11. Guided tours

The commercial guide exposes steps for the current permitted DOM, including search, chart navigation and related KPI links, inventory, periodic targets, actuals and history, account menu and ready integrations. The desktop launcher and existing Namayar entry remain available when entitled. Mobile retains the existing no-separate-launcher behavior. The full-feature legacy guides retain their previous copy and steps.

## 12. Demonstration feedback

Feedback requires both entitlement and the explicitly enabled demo artifact option. It preserves element selection, review, deletion and the existing JSON format. Commercial selection avoids form controls and captures structural selectors without page excerpts. Export removes captured text, titles, URLs and record IDs, and redacts recognizable tokens, credentials, email and URLs in user-authored text. Use synthetic data for this tool and review authored comments before sharing. Production packages default to feedback off.

## 13. Operational readiness rules

Entitlement, current authenticated authorization and adapter readiness are distinct. Readiness is served by the scoped snapshot and can be turned off by the deployment operator. Namasaz requires at least one ready, authorized operation group. Power BI requires at least one enabled report for the current user. Missing optional readiness leaves Chart and KPI available. Login and recovery use the narrow public options separately from the account form. The anonymous chart/KPI promotional manifest still exposes only public-safe category identifiers.

## 14. Full-feature regression

The legacy build retains Chart, KPI, Process, OKR, demo accounts, avatars, Namayar, Namasaz, reports, desktop/mobile navigation and Persian RTL layouts. The existing browser suite remains in use, including the Phase 4 visual acceptance checkpoint.

## 15. E4U acceptance

The isolated browser profile exercised live Chart and KPI answers, refused requests for disabled resources, confirmed a durable Namasaz department write, exported a sanitized feedback note and displayed a registered report only for the authorized role. Provider embedding was checked with the external browser request intercepted. Prior E4U tests cover position-to-KPI, periodic targets, actuals, histories, search, route guards and revalidation. The readiness-off fixture preserves the core workspaces.

## 16. Database migrations

Apply `05-accounts.sql` for account state, provider endpoints and scoped personalized snapshots, `06-namayar.sql` for optional readiness and fixed-domain retrieval, `07-namasaz.sql` for approved write paths, and `08-reports.sql` for the registry and report permissions. These follow the Phase 3 cutover and Phase 4 public projection. Commercial migrations remain outside the legacy stream.

## 17. Modified files

- Commercial account handler and validators integration in `presentation/supabase/functions/nama-commercial-accounts`. Commercial migrations `05-accounts.sql` through `08-reports.sql`.
- Commercial portal paths in `App.tsx`, `Login.tsx`, `CommercialAccounts.tsx`, `CommercialNamasaz.tsx`, `AccountMenuActions.tsx`, `availability.ts`, `commercial-api.ts`, `types.ts`, `demo-access.ts`, `namayar/Namayar.tsx` and `namayar/commercial.ts`.
- Report, tour and feedback updates in `KpiMonitoring.tsx`, `PowerBiReports.tsx`, `tour-steps.ts`, and the two feedback sources. Commercial build configuration in `scripts/build-commercial-pages.mjs`.
- Isolated SQL, browser, release and provider verification in the commercial test runners, tests and fixture files. Deployment preparation is in this report and the commercial runbook.

## 18. Automated validation

| Check | Local result |
| --- | --- |
| Builds and routes | Production and commercial packages, TypeScript, artifact validation, and coverage for 18 exact routes and four route families passed. |
| Node | 44 passed, including the commercial demo export test. |
| Legacy Playwright | 62 passed, with fixture-backed provider requests. |
| Deno | Legacy account check, lint and all five tests passed. The commercial account handler passed check and lint. |
| PostgreSQL | Legacy account/RLS and application checks passed. The Phase 3 commercial access and Phase 5 integration SQL suites passed in separate disposable databases. |
| PostgREST and Chromium | Passed for the restricted and full entitled profiles, with synthetic sessions. The report iframe used an intercepted provider request. |
| Actual local GoTrue | Passed with actual GoTrue, Deno and PostgREST against a disposable database. Recovery used a locally generated one-time token without mail delivery. |

Hosted SMTP delivery, provider-side Power BI authentication, live customer import and hosted deployment smoke were unexecuted. See the runbook for reproducible local commands.

## 19. Hosted deployment prerequisites

Obtain explicit approval for a dedicated isolated environment and HTTPS origin. Apply migrations to the reviewed target, provision organization, synthetic data and trusted owners, configure the separate Edge function and provider, publish the intended policy, and verify CORS, Auth and readiness against the actual hosted candidate. GitHub Pages is a static-only option when the approved origin and external gateway meet the deployment requirements.

## 20. External service dependencies

Core Chart, KPI, search and commercial Namayar require the scoped application data path. Account provisioning requires the Auth API and scoped Edge handler. Password recovery additionally requires the configured SMTP relay. Optional reporting requires the external Power BI service and its independently enforced access. Neither core workspaces nor the commercial assistant require external AI.

## 21. Outstanding release blockers

| Scope | Remaining acceptance |
| --- | --- |
| E4U hosted demonstration | Approved isolated infrastructure, HTTPS/CORS, agreed synthetic dataset, actual hosted Auth and smoke walk-through. |
| E4U production | Deployment, configured account and mail lifecycle including recovery if offered, tenant and data security review, audit/backup sign-off, and approved operational readiness. |
| Optional Power BI | Actual report owner approval and hosted external authorization with permitted and denied identities. |
| External AI | Explicit customer data-processing approval and commercial provider acceptance before introducing remote retrieval or model transmission. |

## 22. Deferred commercial functionality

Process and OKR editing, APQC, commercial RACI/DOA and Document management, AD/SSO, offline or centralized licensing and local model deployment remain deferred. Existing legacy implementations are preserved.

## 23. Rollback

Turn off the affected operator readiness flags first and withdraw ingress if the whole candidate must be reverted. Restore the compatible static artifact and keep account associations, audit history, KPI data, saved policies and Phase 3 grants in the protected database. Follow the runbook when recovering the database or switching to a reviewed backup.

## 24. Phase 6 prerequisites

Start from an approved isolated hosted environment and build SHA. Run the hosted Auth and recovery matrix, validate synthetic E4U data and provider-side report permissions if applicable, and capture an operations sign-off before any production provisioning. No deployment, release tagging, production merge, RassanNama propagation or Phase 6 change was performed.

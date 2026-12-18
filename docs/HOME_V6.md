# Home V6 review

The Demo Home at /dashboard uses the existing shell, date, search, contact avatars, OKR calculations and KPI chart renderers. Its components and preference adapter live in presentation/portal/home. The user-facing name is «خانه». The /dashboard URL remains stable in version 1.2.0.

## Deployment prerequisite

Do not deploy the frontend alone to authenticated Demo users. Verify the recorded migration 20261218065703_nama_home_v6.sql before deploying Home. The migration filename matches the hosted history. New installations should run it once, after the account lifecycle schema.

The migration creates nama_demo_home and two authenticated RPCs, nama_home_read and nama_home_save. Ownership uses auth.uid(), the organization comes from the current Demo snapshot, and live_session enforces existing account activation and revocation rules. JSON shape and limits are validated on the server. An expected revision protects against stale edits. Direct writes are revoked. Legacy nama_demo_preferences constraints and records remain unchanged.

Account lifecycle Demo accounts use the shared RPC and show a real load/save error when the migration is unavailable. They never silently fall back to local storage. Browser-backed Demo instances retain per-organization and account local preferences. First use reads the matching legacy quick-links record, retaining kind, order and alias. The first successful explicit layout save persists the imported references. Existing quick-links and kpi-cards records are not changed.

## User operations

Personalize creates a draft. Adding, naming, configuration, moving, resizing and removing modify only the draft. Save writes once using the loaded revision. Cancel restores the loaded layout. A missing layout receives defaults. An explicitly empty saved layout stays empty. Load failures offer retry. Save failures retain the draft. A stale revision must be cancelled and reloaded before editing the latest version.

Only Quick Links, Selected Chart and Selected Documents permit repeated instances. Links resolve against current authorized records every time they render and before save. Manual process selections affect preferences only. Personal processes use RACI/DOA position IDs. Personal KPIs use current person subjects or legacy position links. Organizational visibility is not treated as personal ownership.

Charts store an existing chart ID, read its live authorized source and use the existing renderer. Home never writes source chart settings or measurements. Legacy and V1.1 adapters follow the current KPI feature flag. Missing sources remain visibly unavailable. Permission or identity changes invalidate loaded chart context.

## Review and rollback

Run npm ci, npm run typecheck, npm test, npm run build, node scripts/check-route-coverage.mjs and npm run test:e2e from presentation. With a disposable PostgreSQL container run bash scripts/check-home-database.sh CONTAINER. The runner creates and drops an isolated database. It must not be pointed at hosted environments.

For application rollback, revert the Home integration commit. Leave the new preference table and RPCs in place to preserve choices. Removing them, if separately authorized later, affects Home preferences only and must be preceded by an export. No historical migration is edited.

## Parallel integration

Recheck App.tsx's /dashboard dispatch, DashboardWidgets search/date exports, Namayar task registry and tours after the other work lands. The only KPI implementation edits export its existing render function and scope conversion for reuse. Home's resize adapter owns V6's 1/2/4 track and 2/3/4 row sizing because KPI's current handle saves its own presets and has no compatible draft preview callback. Test equivalence before adopting a later shared utility.

The attached HTML is a visual reference only. Its runtime, fake identities and fixtures are excluded. Review artifacts stay outside Git. No live database, function, Pages, version or release change is part of this branch.

## Task validation

Base snapshot: 9158d10712860fc7d16d6698179a2cae21d2fc78. TypeScript, 18 unit tests, production build and route coverage passed. The full browser run passed 88 tests. Touch-header reordering was subsequently added and its focused browser test passed independently. Browser widths covered 320, 390, 768, 1024, 1366, 1440 and 1920. Resize preview and final bounding boxes were compared within 1 CSS pixel.

The existing account/KPI SQL suite and the new Home SQL suite passed in a disposable PostgreSQL 17 container. Hosted migration, hosted RPCs and actual live account cutover have not been tested or performed. The supplied V6 HTML was inspected locally in normal/edit, desktop/mobile, full/limited and picker states. No prototype runtime is included.

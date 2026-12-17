# Adaptive Full-Viewport Layout Standard

Nama sizes the workspace in CSS pixels at the browser’s current viewport. The root follows the dynamic viewport and preserves the reserved mobile navigation, safe-area and assistance space. The desktop shell uses a navigation column and a flexible workspace. The workspace allocates an intrinsic header row and a `minmax(0, 1fr)` content row. The main workspace is the default vertical scroll region. Standalone login screens scroll in the app mount.

## Shared primitives

| Primitive | Use |
| --- | --- |
| `layout-shell` | Apply to the root of `Shell` and preserve its sidebar, header, main and mobile navigation landmarks. |
| `layout-page` | Allow a route wrapper to shrink with the workspace. Intrinsic flow is the default. |
| `layout-fill` | Opt into remaining-height allocation on desktop. Use for dashboards, editors and canvases that benefit from available height. |
| `layout-column`, `layout-grow` | Allocate remaining space through nested wrappers. Keep headers, filter rows and action bars intrinsic. |
| `layout-toolbar` | Wrap controls and headings with the shared gap. Retain accessible names and focus states. `Heading` already uses it. |
| `layout-card-grid` | Use content-aware columns. Adjust `--layout-card-min` for the minimum readable card. |
| `layout-split` | Use two flexible tracks that stack on mobile. Stack earlier with a container query if the content needs more room. |
| `layout-canvas` | Wrap an interactive canvas and size it from its parent. Retain a usable minimum. |
| `layout-list`, `layout-table` | Bound long desktop tables in a fill page and scroll within the table wrapper. Allow vertical scrolling to continue in the parent when the table fits or reaches either edge. |
| `layout-scroll` | Use for a content region with a constrained height, such as a widget list or dialog. |
| `layout-dialog` | Bound a dialog within the viewport and let it scroll. Keep overscroll contained at the dialog boundary. The shared `Modal` applies this automatically. |

`adaptive-layout.css` defines `--layout-viewport`, `--layout-gutter`, `--layout-padding-block`, `--layout-gap`, `--layout-card-min`, `--layout-canvas-min` and `--layout-dialog-inset`. Colors, typography and visual styling still come from the theme and component styles. Use logical properties for RTL. Use controlled `clamp()` values for spacing and headings without reducing type below a readable size.

## Width, height and scrolling

- Use the existing 760px mobile boundary for app-shell behavior. Use the named `workspace` inline-size container for decisions that depend on the space after the sidebar. The dashboard stacks widgets when that content area is 50rem or narrower. Cap sparse widget and chart grids on tall screens to avoid stretching compact content.
- Short desktop viewports use tighter gutters and sidebar spacing at 740px height. Let content flow into the workspace scroll region when controls, reports or minimum canvas sizes exceed the available height.
- Prefer one vertical scroll area per task. Keep scrolling local to bounded widgets, tables, dialogs, chat transcripts and canvases where their controls need to stay accessible. Make scroll regions keyboard reachable when their contents have no focus targets.
- Put wide tables and matrices in their own horizontal scroll regions. Preserve semantic headers, row actions and sorting. Keep the existing mobile card pattern for tables that already implement it.
- Use `min-inline-size: 0` for grid and flex children and `min-block-size: 0` for shrinkable intermediate wrappers. Use `minmax(0, 1fr)` for tracks that must fit content in the available space.
- Keep existing mobile navigation, keyboard handling and chart-specific browser views. Let mobile pages stack and scroll. Keep login and account flows usable at short heights.
- Avoid fixed page widths, repeating viewport-minus-header calculations, clipping overflow to force a fit, CSS zoom, scaling a page with transforms and making a second shell inside a route.

## Full-viewport page example

```tsx
<section className="layout-page layout-fill">
  <Heading title="عنوان صفحه" action={<ReportActions />} />
  <div className="layout-column layout-grow">
    <div className="toolbar layout-toolbar"><ReportFilters /></div>
    <div className="layout-canvas layout-grow"><ReportChart /></div>
  </div>
</section>
```

SVG charts can use their rendered container and a stable `viewBox`. Graph components using React Flow should call `useCanvasResize` within the provider. Let React Flow fit on initialization. On resize, preserve zoom and the graph point in the center. For visualizations that cache their pixel dimensions, observe the actual container with a cleaned-up `ResizeObserver` and update after a meaningful size change. Keep navigation and selection behavior independent of resizing.

## Acceptance checks

Build, type check and run Playwright from `presentation`. Check the CSS viewport at 100% zoom. Cover short desktop, tablet and phone, plus 3:2, 16:9, 16:10 and ultrawide viewports. Resize without reloading. Confirm working RTL navigation, reachable controls, no workspace-width overflow, and natural scrolling for long content. Check geometry or interaction as well as screenshots. For scroll areas prove that meaningful offscreen content can be reached. For chart changes verify that the canvas grows and preserves manual zoom. Capture representative screenshots as Playwright artifacts. Add or extend route tests with every new page or major component.

## Applying the standard to RassanNama

1. Inventory route wrappers, shared shell, viewport reservations, responsive styles and existing tests in RassanNama.
2. Port the layout tokens, primitives and React Flow resize hook. Map them onto RassanNama’s existing shell and components and resolve CSS precedence in that application.
3. Opt routes into fill, list or intrinsic flow based on how each screen is used. Retain mobile and access-specific variants.
4. Adapt the Playwright fixtures to RassanNama’s routes and data contracts. Run the same viewport and interaction checks in a separate branch, then validate real authentication and embedded reports in its test environment before any release.

## Mandatory CI gate

Every push and pull request runs the complete Chromium suite. A failing route coverage check, type check, build, or browser test fails the regression job. GitHub Pages deployment on `main` depends on that job. CI uploads HTML and JUnit reports, screenshots and failure traces.

For a new route, add a Playwright test named `responsive route /your/path`. Use a valid concrete URL for a parameterized route and cover its routed modes. Assert identifiable page content and horizontal bounds on desktop and mobile. Add a tablet or short-window case where the layout changes. The coverage checker compares Playwright's discovered tests against literal paths and prefixes in `App.tsx` and the registered governance sections. Update the checker when routing registration changes, including when adding a route family outside those locations.

A route rendering successfully is only a smoke check. For existing features, keep interaction assertions for objectives, chart portraits, process connections, assistants, login, feedback, and report embeds. When UI behavior changes, update the assertions to exercise the user action and verify the resulting state. Test fixtures cover layout and interactions without live data writes. The Pages workflow separately checks the actual deployed login screen and the expected fingerprinted stylesheet.

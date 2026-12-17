# Adaptive Full-Viewport Layout Standard

- Follow [the adaptive layout standard](docs/ADAPTIVE_LAYOUT_STANDARD.md) for all new pages and major components.
- Reuse the shared shell, layout primitives and responsive tokens. Avoid unnecessary fixed dimensions and independent page-specific layout systems.
- Preserve desktop and mobile responsiveness, RTL and existing functionality when changing visuals.
- Test layout behavior after modifying existing pages. Update responsive regression tests when adding pages or major components.
- Run the full Playwright suite on every push and pull request. Responsive and functional regressions must fail the CI check before Pages can deploy.
- Add executable desktop and mobile coverage for each new route and routed mode. Keep the route coverage checker in sync with any dispatch changes.
- Preserve existing feature assertions. Extend them for changed interactions and review the CI HTML report, screenshots, and traces when checks fail.

# Namayar and guided tours

- Whenever a user-facing feature, workflow, route, form, dialog or major UI control changes, review and update Namayar knowledge, navigation, contextual guidance and guided tours in the same change. Keep stable data-tour targets, effective permissions, feature availability, local answers and desktop/mobile tests in sync. Run the knowledge coverage tests with npm test from presentation.

# Keep the interface simple

Always prioritize the simplest possible user interface for new features and UI changes.

- Give each operation one clear, natural location. Avoid redundant controls and duplicated workflows.
- Minimize interaction steps, explanatory text and configuration options.
- Prefer native scrolling and avoid unnecessary nested scrollbars.
- Keep interactions consistent across the application. Do not add complexity when a simpler solution provides the same functionality.

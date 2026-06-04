# Change Log

All notable changes to Mycelium will be documented in this file.

Reference: [Keep a Changelog](http://keepachangelog.com/).

## [0.9.0] - 2026-06-05

Public beta ahead of a 1.0 stable release.

### Added
- Inferred reference edges: dashed call/usage links between symbols, layered on
  the containment tree, with a **⇄ Refs** toolbar toggle.
- Hover tooltips showing a node's type / file / line / connection count, and an
  edge's direction and kind.
- Settings: `mycelium.maxFiles`, `mycelium.include`, `mycelium.exclude`,
  `mycelium.inferReferences`, `mycelium.maxRefSymbols`.
- Empty-state message instead of a blank canvas when there's nothing to show.
- MIT `LICENSE`, plus `repository` / `bugs` / `icon` / keyword metadata for the
  Marketplace; a GitHub Actions CI workflow (type-check, lint, build, test).

### Changed
- Faster updates: workspace rescans are debounced and no longer re-run on every
  editor tab-switch (only on save / settings change / manual refresh).
- Disconnected (edge-less) symbols are gathered into a compact cluster below the
  graph instead of fcose's stray grid; looser default spacing for the Spread
  layout.
- Node / edge counts moved out of the toolbar to their own row so the toolbar
  stays single-line in a narrow panel.

## [0.1.0] - 2026-05-31

First tagged release.

### Added
- Workspace-wide symbol graph: every source file becomes a node with its symbols
  beneath it (falls back to the active file when no folder is open).
- Colour-coded, theme-aware nodes / labels / edges by symbol type, with a
  clickable legend that filters the graph (noisy leaf types hidden by default;
  **All** resets).
- Click-to-focus drill-down: tap a node to zoom into its 1–2 degree
  neighbourhood; tap the background or **Reset** to zoom back out.
- Layout picker: fast force-directed **Spread** (fcose, default) plus
  left-to-right and top-down trees.
- PNG export, and Refresh / Fit / Layout / Export toolbar and command-palette
  actions.
- Integration test suite (GraphStore + extractor, including cross-file symlink
  cases).

### Changed
- Graph libraries (cytoscape / dagre / fcose) are bundled locally and loaded
  under a strict Content-Security-Policy — works offline, no CDN.
- Webview context is retained when hidden, so switching away no longer
  reloads / rescans the workspace.
- Workspace scan runs with bounded concurrency; symbol ids are namespaced per
  file; files are de-duplicated by real (symlink-resolved) path.
- Node types now reflect real `vscode.SymbolKind` names (was always `symbol`).

### Fixed
- Graph appears on open (auto-retry while language servers are cold) instead of
  needing a manual Refresh.
- Minimum zoom is clamped so huge graphs no longer shrink to invisible specks.
- Replaced the broken inline webview HTML; removed the orphaned
  `src/views/graphView.html`.

## [0.0] - 2025-12-25

- Initial push.

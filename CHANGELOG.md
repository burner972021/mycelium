# Change Log

All notable changes to Mycelium will be documented in this file.

Reference: [Keep a Changelog](http://keepachangelog.com/).

## [0.0] STILL UNDER DEVELOPMENT

### Unreleased

- Click-to-focus drill-down: tap a node to zoom into it and its 1–2 degree
  neighbours; tap the background (or the **Reset** button) to zoom back out.
- Hide noisy leaf symbols (Variable/Constant/literals) by default so large
  graphs are legible; toggle any type back on from the legend.
- Parallel workspace scan (bounded concurrency) plus an auto-retry when language
  servers are still cold, so the graph shows on open without hitting Refresh.

- The **Spread** layout now uses `fcose` (fast force-directed) instead of the
  built-in `cose` — dramatically faster on large graphs — and is the default.
  Quality auto-drops to `draft` above 1000 visible nodes for speed.
- Retain the webview context when the view is hidden
  (`retainContextWhenHidden`) so the graph no longer reloads/rescans every time
  you click away from and back to the view.

- Filter the graph by symbol type via a clickable legend (with an **All** reset),
  so large workspaces can be decluttered down to just the structural symbols.
- Layout picker: left-to-right tree, top-down tree, or a force-directed **Spread**
  view; disconnected file-trees are spaced apart instead of stacked in a line.
- Clamp the minimum zoom so huge graphs no longer fit down to invisible specks;
  filtering and Fit operate on the visible subset.

- Workspace-wide scanning: every source file becomes a node with its symbols
  beneath it (falls back to the active file when no folder is open). Symbol ids
  are now namespaced per file to avoid cross-file collisions.
- De-duplicate files by real (symlink-resolved) path so a symlink and its target
  aren't rendered twice; unreadable files / broken symlinks are skipped quietly.
- Bundle cytoscape / dagre / cytoscape-dagre locally (copied to `media/vendor`
  at build time) so the graph works offline; tightened the webview CSP to drop
  the CDN allowance.
- More readable layout: left-to-right by default, fit-on-render, better spacing,
  and a toolbar button to toggle direction (LR / TB).
- Added an integration test suite (GraphStore + extractor, including cross-file
  symlink cases).
- Colour-code nodes, labels, and edges by symbol type, with a legend
- Theme-aware (dynamic) graph colouring
- Real symbol kinds are now used as node types (was always `symbol`)
- PNG export of the graph (toolbar button + `Mycelium: Export Graph as PNG`)
- Toolbar controls (Refresh / Fit / Export) and matching commands
- Moved the inline webview HTML into `media/graph.html` + `media/graph.css` +
  `media/graph.js`, with a Content-Security-Policy and nonces
- Removed the orphaned, out-of-sync `src/views/graphView.html`

### Initial push: 25/12/2025

- pushed all files
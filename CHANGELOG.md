# Change Log

All notable changes to Mycelium will be documented in this file.

Reference: [Keep a Changelog](http://keepachangelog.com/).

## [0.0] STILL UNDER DEVELOPMENT

### Unreleased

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
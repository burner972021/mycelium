# Mycelium 🍄

Mycelium is a VS Code extension that provides a live graph view of symbols and their relationships in your code. It automatically extracts nodes and edges from your open files and displays them in an interactive, DAG-style graph. 

What separates Mycelium from VS code's built-in outline viewer is its ability to scan and display symbols from all files in your workspace/folder.


## Features 🌿

- Real-time symbol graph in the sidebar
- Workspace-wide scanning: every source file becomes a node with its symbols beneath it
- Interactive, zoomable DAG layout
- Heuristic project view
- Colour-coded nodes, labels, and edges by symbol type
- Clickable legend that filters the graph by symbol type (hide Variables,
  Constants, etc. to declutter large workspaces)
- Theme-aware (dynamic) graph colouring
- Export the graph as a PNG image
- Multiple layouts: a fast force-directed **Spread** view (default, powered by
  fcose) and tree views (left-to-right or top-down)
- Click-to-focus drill-down: tap a node to zoom into it and its 1–2 degree
  neighbours; tap the background or **Reset** to zoom back out
- Graph state is retained when the view loses focus (no reload/rescan on refocus)
- Works offline — graph libraries are bundled, no CDN/network required
- Refresh / Fit / Layout / Export controls in the view toolbar (and command palette)


## Usage 🚀

Open the **Mycelium** view from the activity bar. With a folder open, the graph
scans every source file in the workspace and groups each file's symbols beneath
a file node; it rescans on save and when you switch editors. (With no folder
open, it shows the symbols of the active file.) Use the toolbar to **Refresh**
(rescan), **Fit** (recentre), pick a **Layout**, or **Export PNG**. The Refresh
and Export actions are also available from the command palette (`Mycelium: …`).

**Decluttering large graphs:** click a type in the legend to hide/show all nodes
of that type (e.g. turn off *Variable* and *Constant* to see just the structure);
**All** restores everything. The **Layout** dropdown offers a left-to-right or
top-down tree, plus a fast force-directed **Spread** view (the default) that fans
nodes out in 2D instead of stacking them in a line. The view also clamps how far
it zooms out so nodes stay visible on very large workspaces — use scroll/drag to
pan.


## To-do ✅

- Edge inference between symbols (calls / references), not just containment
- Filtering by symbol type
- Configurable scan limit / include & exclude globs (currently caps at 200 files)


## Development 🛠

```bash
npm install
npm run watch     # incremental build; or press F5 in VS Code to launch the Extension Host
npm test          # integration tests (needs a display — use `xvfb-run -a npm test` on headless Linux)
```

The webview libraries (cytoscape / dagre) are copied from `node_modules` into
`media/vendor` by the build step, so no network access is needed at runtime.


## Release Notes 📖

Ver. 0.0. Still under development! Come back soon ^^

## Changelog 📝

Latest changes documented below. For detailed view, see [CHANGELOG.MD](CHANGELOG.md).
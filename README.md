# Mycelium 🍄

Mycelium is a VS Code extension that provides a live graph view of symbols and their relationships in your code. It automatically extracts nodes and edges from your open files and displays them in an interactive, DAG-style graph. 

What separates Mycelium from VS code's built-in outline viewer is its ability to scan and display symbols from all files in your workspace/folder. Additionally, the symlinks are displayed as a graph, for your larping pleasure.


## Features 🌿

- **Workspace-wide symbol graph** — every source file and its symbols, live in the sidebar
- **Inferred reference edges** — dashed call/usage links between symbols on top of the containment tree; toggle with **⇄ Refs**
- **Hover for details** — point at any node or edge to see its type, location, and connections
- **Search** — find a file or symbol by name and jump to it in the graph (**Ctrl+F** / **Cmd+F** with the view focused)
- **Go to source** — focus a node, then open its file at that symbol
- **Click-to-focus drill-down** — tap a node to zoom into its 1–2 degree neighbourhood; background or **Reset** zooms out
- **Type filtering** — starts with files, classes and functions; click the colour-coded legend to show other types (**All** shows everything)
- **Layouts** — fast force-directed *Spread* (default) plus left-to-right / top-down trees
- **Configurable** — scan limit, include/exclude globs, and reference inference are all settings
- **Export & controls** — PNG export and Refresh / Fit / Layout, in the toolbar and command palette
- **Explain this neighbourhood** — focus a node and a language model describes the cluster (needs a model, see below)
- **Works offline** — graph libraries bundled; only **Explain** may use the network


## Usage 🚀

Open the **Mycelium** view from the activity bar. With a folder open, the graph
scans every source file in the workspace and groups each file's symbols beneath
a file node; it rescans on save (and whenever you change a Mycelium setting).
With no folder open, it instead shows the symbols of the active file and follows
you as you switch editors. Use the toolbar to **Refresh** (rescan), **Fit**
(recentre), pick a **Layout**, toggle **⇄ Refs**, or **Export PNG**. The Refresh
and Export actions are also available from the command palette (`Mycelium: …`).

**Reference edges:** beyond the file→symbol containment tree, Mycelium overlays
dashed edges where one symbol calls or uses another (inferred from your language
server). Toggle them with **⇄ Refs**, or turn the (more expensive) inference off
in settings. **Hover** any node or edge for a details popup.

**Decluttering large graphs:** only files, classes and functions are shown at first.
Click a type in the legend to show or hide all nodes of that type (e.g. *Method*);
**All** shows everything. The **Layout** dropdown offers a left-to-right or
top-down tree, plus a fast force-directed **Spread** view (the default) that fans
nodes out in 2D instead of stacking them in a line. The view also clamps how far
it zooms out so nodes stay visible on very large workspaces — use scroll/drag to
pan.


## Explain this neighbourhood ✦

Added for a take-home assessment, on top of v0.9.0. Changes:
[`pre-assessment...main`](https://github.com/burner972021/mycelium/compare/pre-assessment...main).
Planning notes are in [`technical-assessment/planning/`](technical-assessment/planning/).
[`tests/`](tests/) is a small Python project for trying Explain by hand.

**Run it**

1. `npm install`, then press F5 in VS Code and open a folder in the new window.
2. Make a model available: sign in to GitHub Copilot, or add one under
   **Chat: Manage Language Models**.
3. Open the Mycelium view, click a node, then click **✦ Explain**. Approve the
   permission prompt the first time. To ask about one relationship, click a line
   and then **✦ Explain link**: only the two symbols it joins are sent.

**What is sent, and when:** nothing until you click Explain. Then the focused
node, its immediate neighbours, their edges and source snippets go to the
model, capped at 24,000 characters. So is a codebase overview of at most 1,800:
the opening of the root `README.md` and a list of files with their top-level
symbols. Node types hidden in the legend are not
listed as symbols in the neighbourhood, but their code can still appear inside a parent's snippet.
Snippets are not scanned for secrets. Paths are sent relative to the workspace.

**Trade-offs**

- Uses VS Code's Language Model API, so Mycelium holds no API keys. You depend on
  VS Code and a provider for model access, and Mycelium takes the first model offered.
- Output is shown as plain text: no markdown, and no HTML injection from the reply.
- Reference counts, cycles and large functions are computed in code and given to
  the model. The thresholds (5 inbound refs, 80 lines) are arbitrary.
- The budget counts characters, not tokens.

**Known weaknesses**

- Explanations can be wrong. In a first run with GPT-4o mini, the model reported a
  reference cycle that does not exist. The prompt has since been tightened; that
  change has not been re-checked against a real model. Verify claims in the graph.
- In untyped Python, calls through a parameter (`graph.neighbours()` in `tests/algorithms.py`)
  get no reference edge, so the model has to read them from the source.
- Reference edges depend on the language server and are capped, so they can be incomplete.
- A save that changes the graph (including shifted line numbers) resets focus and
  stops a running explanation.
- `vendor/` folders and `*.min.js` files are never scanned, even if first-party.
- Above 200 visible nodes the fitted view is too small for labels; focus a node or zoom.
- After opening, only file nodes show until the language server has started.
- Hub symbols have huge neighbourhoods, and much gets cut (the panel says how much).
- Comments in code could try to steer the model. It has no tools, but treat the
  text as a suggestion, not a fact.
- The webview (`media/graph.js`) has no automated tests; only its search ranking does.

**Next:** dogfood and tune the budget, keep focus across redraws, rescan only changed
files, a file-level view for large projects, a model picker,
then natural-language search.


## Settings ⚙️

| Setting | Default | What it does |
| --- | --- | --- |
| `mycelium.maxFiles` | `200` | Max source files scanned for the graph. |
| `mycelium.include` | `""` | Glob of files to include (empty = built-in source glob). |
| `mycelium.exclude` | `""` | Extra exclude glob, merged with the built-in excludes. |
| `mycelium.inferReferences` | `true` | Overlay inferred call/reference edges. |
| `mycelium.maxRefSymbols` | `400` | Cap on reference queries (`0` disables inference). |


## To-do ✅

- Richer edge inference (imports, inheritance/implements)
- Per-language tuning of which symbol kinds are shown by default
- Persisting layout/filter preferences across sessions


## Development 🛠

```bash
npm install
npm run watch     # incremental build; or press F5 in VS Code to launch the Extension Host
npm test          # integration tests (needs a display — use `xvfb-run -a npm test` on headless Linux)
```

The webview libraries (cytoscape / dagre) are copied from `node_modules` into
`media/vendor` by the build step, so no network access is needed at runtime.


## Release Notes 📖

Ver. 0.9.0 (beta) — feature-complete preview ahead of 1.0: reference-edge
inference, hover details, configurable scanning, faster updates, and Marketplace
packaging. See the [to-do](#to-do-) for what's left before 1.0 and the
[CHANGELOG](CHANGELOG.md) for details.

## Changelog 📝

Latest changes documented below. For detailed view, see [CHANGELOG.MD](CHANGELOG.md).
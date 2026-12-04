# Plan: features from `objectives.md`

Status: scope answered 2026-12-04, **awaiting a go to build**. No code for features 2 to 5
has been written.

| # | Objective | Status | Proposal |
| --- | --- | --- | --- |
| 1 | Explain a node and its relationships | Built, see `plan.md` | Immediate neighbours (done); add a codebase overview |
| 2 | Search for a node | Not started | Plain search now, AI search **later** |
| 3 | Highlight orphaned nodes | Not started | Build, as "no references found" |
| 4 | Hotspot detection | Not started | **Later** |
| 5 | Jump to source, delete unused | **Jump built** | Delete cut |

## Before any new feature
- Run Explain against Copilot and record the result. Feature 1 is the core deliverable.
- Commit the current work in small steps, so each new feature is a reviewable diff.

## Order: 5a, 2, 3 (feature 4 later)

Smallest and most reusable first. Each is one commit with its tests.

### 5a. Jump to source (small)
- **UI:** a **Go to source** button, enabled while a node is focused. Not double-click: the
  first click re-lays out the graph, so the second lands somewhere else.
- **How:** the webview sends the node ID; the host looks it up in `store.locations` and
  calls `showTextDocument` at that line. Unknown IDs are ignored, so the webview can never
  name a path to open.
- **Tests:** known ID opens the right line; unknown ID does nothing.

### 2. Search (small)
- **UI:** a search box listing up to 10 matches by name, with type and file. Enter focuses
  the match, re-enabling its type if hidden.
- **How:** webview only, case-insensitive substring, ranked exact, prefix, then substring.
- **Tests:** ranking, as a pure function.
- **Smart search (later):** ask the model to pick node IDs from the symbol list. It is the
  stretch goal in `CLAUDE.md`, allowed only once the core is done, tested and documented.
  It costs credits and sends every symbol name, so plain search comes first.

### 4. Hotspots (small to medium) — later
- **Definition:** number of distinct symbols referencing a node. Simple and explainable.
- **UI:** a **Hotspots** toggle that enlarges and colours the top nodes and shows counts.
- **How:** computed from the `ref` edges. Say so on screen when the 400-lookup cap was
  hit, because symbols past it show zero.
- **Not included:** centrality scores, churn from git history.
- **Tests:** ranking, ties, no references, capped scan.

### 3. Possibly unused symbols (medium, most risk)
**The graph's edges cannot answer this.** On `tests/`, "no incoming link" would flag:
- `neighbours`, which `bfs` and `dfs` call through an untyped parameter;
- `explore`, which `dfs` calls, but a parent-to-child reference is not drawn.

Module-level calls and symbols past the 400 cap are missed too.

- **How:** an on-demand **Find unused** action asks the reference provider about each
  function, method and class, ignoring references inside the symbol itself. Progress,
  cancel and a limit on lookups.
- **Skipped as likely false alarms:** constructors, dunder methods, `main`, test files.
- **Wording:** "no references found", never "unused" or "dead". Dynamic calls such as
  `graph.neighbours` will still be reported wrongly, and the UI must say so.
- **Tests:** stub reference provider covering used, unused, self-recursive, nested and
  skipped names, plus cancellation.

### 5b. Delete from the graph (recommend cutting)
- A wrong "unused" result would delete working code, and we know they happen.
- A symbol's range may not include decorators or comments, and imports would be left
  broken.
- Jump to source gets you to the code in one click, where deletion is safe to judge.

If you want it anyway: one symbol at a time, a preview of the exact lines, applied as a
`WorkspaceEdit` so Undo works, never auto-saved, and refused if the file has changed since
the scan. Roughly as much work as features 2 and 4 together.

## Shared concerns
- The toolbar is already two rows in a narrow panel. Put search on its own row and group
  Hotspots and Find unused.
- Webview logic has no automated tests. Put ranking in small pure functions.
- No new dependencies.

## Codebase overview for Explain (built, capped at 1,800)
So the model knows what project a symbol belongs to.
- **Content:** the first paragraph or so of the root `README.md` if there is one, and a
  list of files with their top-level symbols, from the scan already in memory.
- **Size:** at most 3,000 characters, inside the existing 24,000 budget. The neighbourhood
  has priority: the overview is shortened first.
- **No extra model call,** so no added credits for a summary and no second wait.
- **Safety:** delimited as untrusted data, workspace-relative paths only.
- **Conflict:** `CLAUDE.md` says context is "the focused subgraph, never the whole
  workspace". This sends names from the whole workspace and README text, so that rule
  needs your amendment first.
- **Tests:** cap respected, shortened before neighbours, no absolute paths, no README.

## Decided
1. Explain uses immediate neighbours.
2. Delete is cut.
3. AI search is left for later.
4. Build jump to source, search and "possibly unused". Hotspots later.

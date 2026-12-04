# Decision log

Entries marked *proposed* wait for approval of `plan.md`.

## 2026-12-04: Build on 0.9.0, not the uncommitted 1.0.0 work
- **Choice:** the user asked to remove 1.0.0 and improve from 0.9.
- **How:** `git stash` ("uncommitted 1.0.0 work (removed before assessment)") instead of a
  hard discard, so it can be recovered. The stash holds `CHANGELOG.md`, `media/graph.js`,
  `package.json` and `package-lock.json`.
- **Consequence:** 0.9 behaviour is back, including focus being reset on every rescan.

## 2026-12-04 (proposed): Collect the neighbourhood in the extension host
- **Alternative:** send the visible node IDs from the webview.
- **Why:** a pure TypeScript function is unit-testable and the host trusts less of the
  webview's input. **Cost:** the 2-hop rule exists in two places.

## 2026-12-04 (proposed): Side map for locations
- **Alternative:** add `uri` and `range` to `GraphNode`.
- **Why:** `toJSON()` and the webview stay unchanged, so locations cannot leak into them.

## 2026-12-04 (proposed): Plain-text output
- **Alternative:** sanitized markdown through a library.
- **Why:** no new dependency and no HTML injection surface. **Cost:** less formatting, so
  the prompt asks for plain text.

## 2026-12-04 (proposed): Compute notable facts in code
- **Alternative:** let the model infer them from the snippets.
- **Why:** counts and cycles are exact, testable, and survive snippet truncation.

## 2026-12-04 (proposed): Character budget, not token counting
- **Alternative:** `model.countTokens`.
- **Why:** deterministic and testable without a model. **Cost:** only approximates tokens.

## 2026-12-04 (proposed): Work without Copilot through `vscode.lm`, not our own API client
- **Asked:** the user wants the feature to work without Copilot.
- **Choice:** query `vscode.lm` with no vendor filter and let the user add a model in VS
  Code (bring your own key, or the Ollama extension).
- **Alternative:** an API-key path in Mycelium using `SecretStorage`.
- **Why:** no keys, HTTP client or dependency in our code, and it stays within the design
  constraint. **Cost:** setup happens in VS Code's UI, and we depend on its behaviour.
- **Evidence:** VS Code 1.122 release notes: bring-your-own-key works without sign-in.
  The pages checked do not say such models are visible to other extensions. Unverified
  until the spike.

## 2026-12-04: Approved, no commits yet
- The user approved the plan ("go, but dont commit yet"), so the entries above marked
  *proposed* are accepted and implemented. The small-commits step is deferred.

## 2026-12-04: Model spike folded into the first real run
- **Alternative:** a throwaway extension first, as planned in task 0.
- **Why:** only the user's signed-in VS Code can reach a model, and the user has Copilot
  Student, a standard provider. The code is not tied to a vendor. **Risk:** model access
  problems show up late.

## 2026-12-04: Short children stay in their parent's snippet
- **Choice:** only children of 4 or more lines are elided and sent on their own.
- **Why:** TypeScript reports each property as a symbol; eliding them all left parents
  hollow and spent the budget on one-line fragments.

## 2026-12-04: `package-lock.json` left alone
- Its version field was already stale (0.0.1) at 0.9.0, and no dependency changed.

## 2026-12-04: Planning docs live in `technical-assessment/planning/`
- **Choice:** the user asked for the folder to move from the repo root, which keeps all
  assessment material together. `planning/...` in `CLAUDE.md` is relative to that folder.

## 2026-12-04: Shorter explanations (100 words, was 250)
- **Why:** the user asked for shorter output; the panel is a narrow sidebar.
- **Cost:** less detail on large neighbourhoods. The limit is a request in the prompt, so a
  model can exceed it.

## 2026-12-04: Skip `vendor/` and minified files
- **Why:** the user reported slow rendering. In this repo `media/vendor/` gave about 9,350
  of 10,480 nodes. Excluding it took layout from about 7 s to 0.7 s (headless Chrome).
- **Alternative:** show a partial graph first and add ref edges later. Not done: warm
  scans took 0.1 s (`tests/`) to 1.5 s, so it was not the main cost.
- **Cost:** first-party code in a folder named `vendor` is hidden.
- **Not fixed:** a cold language server (about 5 s for Pylance on `tests/`).

## 2026-12-04: Readable fitted view
- **Changes outside the original plan** (it cut graph rendering work), asked for by the user.
- **Choice:** tighter layout, swap axes to match the panel, scale nodes and labels up to
  2.5x when 200 or fewer nodes are visible. On `tests/` at 450x900: nodes 10 px to 20 px,
  labels from hidden to 11 px.
- **Cost:** some labels overlap in dense spots.

## 2026-12-04: Warm-up retries and skipping unchanged redraws
- **Asked:** the user chose these two options for slow first open.
- **Choice:** retry at 250 ms to 4 s until the graph is non-empty and holds still. Compare
  an order-independent fingerprint and only redraw on change.
- **Alternatives not taken:** show symbols before references; rescan only changed files.
- **Cost:** a few extra background scans on first open. The newest scan is always kept, so
  cached explanations are dropped on every save even without a redraw.

## 2026-12-04: Deterministic scan order
- **Why:** unchanged files gave different reference counts (113, 102, 109 on `tests/`), so
  every rescan looked like a change.
- **Choice:** sort files (real files before symlinks) and reference candidates.
- **Cost:** under the 200-file and 400-reference caps, the same files and symbols are
  always the ones left out.

## 2026-12-04: Show files while the language server starts
- **Asked:** the user wanted nodes without waiting for the server.
- **Choice:** draw bare file nodes immediately, replace them when symbols arrive. Explain
  is disabled meanwhile.
- **Alternatives:** cache the last graph (can be stale); parse files ourselves (a new
  dependency per language).
- **Evidence:** on `tests/`, files at 0.13 s against symbols at about 4.9 s.
- **Cost:** one redraw when symbols arrive.

## 2026-12-04: Explain uses immediate neighbours (was two hops)
- **Asked:** the user's choice: faster, and enough context.
- **Cost:** no view of callers of callers. The focus view still shows two hops, so Explain
  covers less than is on screen. The speed gain has not been measured.

## 2026-12-04: Feature scope from `objectives.md`
- **Build:** jump to source, name search, "possibly unused" symbols.
- **Later:** hotspots, AI search. **Cut:** deleting code from the graph.

## 2026-12-04: Codebase overview in the Explain prompt
- **Asked:** the user, with a cap of 1.5k to 2k characters. Set to 1,800.
- **Content:** README opening (up to 600 characters) and files with top-level symbols. It
  only gets room the neighbourhood leaves. No extra model call.
- **Deviation:** `CLAUDE.md` says context is never the whole workspace. The user approved
  this after being told of the conflict; the rule's text is theirs to update.
- **Safety:** a symlinked `README.md` is not followed.
- **Cost:** files are listed alphabetically, so large projects show only the first ones.

## 2026-12-04: Only ask for notable points that exist
- **Why:** with no cycle found, the model invented one.
- **Choice:** ask for notable points only when the code found some, otherwise say not to
  mention any. Edges now read "uses" instead of "ref" to make direction clearer.
- **Alternative:** show the computed facts in the panel ourselves and never ask the model.
  More reliable; worth doing if invention continues.

## 2026-12-04: Show only File, Class and Function by default
- **Asked:** the user found all types too crowded. Choices survive rescans.

## 2026-12-04: Go to source is a button, resolved in the host
- **Alternative:** double-click a node. The first click re-lays out the graph, so the second
  would land elsewhere.
- **Safety:** the webview sends only a node ID. The host opens the location it recorded, so
  the webview cannot name a path.
- **Cost:** the cursor goes to the first line of the symbol's range, which may be a
  decorator or comment rather than the name.

## 2026-12-04: Commits split by layer, after the fact
- **Why:** the user asked to hold commits while the work was in progress, so the planned
  one-commit-per-task history was not kept.
- **Choice:** group by layer (scanner, AI modules, helpers, UI, docs) so each commit builds.
- **Cost:** the history does not show the order the work happened in; this log does.

## 2026-12-04: Explain for edges
- **Asked:** the user wanted relationships explained too.
- **Choice:** clicking an edge selects it without re-laying out the graph. The prompt holds
  only the two ends, the edges between them and the overview, with its own instruction.
- **Alternative:** a separate button or a context menu. One button that relabels is simpler.
- **Cost:** the extractor does not record where a reference occurs, so the model has to find
  the use in the source, and it can be cut off if that symbol is very long.

## 2026-12-04: Name search in the webview
- **Choice:** case-insensitive substring over all nodes, ranked exact, prefix, substring.
  Choosing a hidden type switches that type on.
- **Where:** `media/search.js`, no DOM access, so the existing tests can load it.
- **Alternatives:** fuzzy matching (a dependency or more code); VS Code's quick pick
  (leaves the graph).
- **Cost:** no search by file path for symbols, and no typo tolerance.

## 2026-12-04: Ctrl+F is a VS Code keybinding with our own focus context
- **Choice:** a `mycelium.search` command bound to Ctrl+F / Cmd+F when
  `mycelium.graphFocused`. The webview reports focus and the host sets that context.
- **Rejected:** a `keydown` listener in the webview (VS Code still opened the editor's
  find) and `focusedView == mycelium.graphView` (never matched).
- **Also needed:** focusing the webview on `pointerdown` over the graph, because a click
  there did not move keyboard focus. Removing it made the shortcut fail again.

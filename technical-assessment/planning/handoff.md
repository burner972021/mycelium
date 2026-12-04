# Handoff (2026-12-04)

## Current state
- All work is committed on branch `feature/explain`, **not pushed**. Version is 0.10.0.
- Explain works with a real model (user's runs: GPT-4o mini through Copilot on `tests/`).
  The first answer, on `Graph`, contained false claims. A later one, on `validate`, matched
  the code.
- Definition of done is **not fully met**: model errors, cancellation and trimming have not
  been seen with a real model, and Explain has not been run on this repo with one.
- The 0.9.0 baseline is `1cc21ce` (`pre-assessment`). Uncommitted 1.0.0 work that predates
  the assessment is in `git stash`.

## Feature status
| Feature | State |
| --- | --- |
| Explain a node (immediate neighbours plus codebase overview) | Built |
| Explain a link (edge) | Built, not yet run with a real model |
| Search by name, with Ctrl+F | Built |
| Go to source | Built |
| Possibly unused symbols | **Not started** (design in `features-plan.md`) |
| Hotspots, AI search | Left for later |
| Delete from the graph | Cut |

## Also changed
| Area | Change | Main files |
| --- | --- | --- |
| Scan scope | Skips `vendor/` and `*.min.js` | `src/extractors/symbols.ts` |
| Determinism | Fixed file and reference-lookup order; real files win over symlinks | `src/extractors/symbols.ts` |
| First open | File nodes at once, retries until the graph settles | `src/graph/refresh.ts`, `graphView.ts` |
| Saves | No redraw when the graph is unchanged | `src/graph/refresh.ts`, `graphView.ts` |
| View | Starts with File, Class and Function; fit sized to the panel | `media/graph.js` |

## Verified
- `npm test`: 59 passing (type check and lint included).
- Isolated real VS Code with injected clicks and keys (temporary script, not kept): Ctrl+F
  after clicking the graph or a toolbar button opens graph search; from the editor it opens
  the editor's find; Enter focuses the match and status counts update.
- Webview in headless Chrome with a fake host (script not kept): button states, requests
  for nodes and links, text-only rendering, cancellation, errors, search.
- Real view provider with a fake webview and Pylance: on `tests/`, file nodes at 0.13 s and
  the full graph (97 nodes) at about 4.9 s; no redraw across rescans of unchanged files.
- Prompts built from real code: no absolute repo path.

## Not verified
- Explain link with a real model, and whether thin dashed lines are easy to click.
- The tightened prompt against the false claims it was meant to stop.
- Go to source by hand in VS Code.
- Cmd+F on macOS.
- Stop, quota and model errors with a real model.
- Tree layouts with the new node scaling.
- A bring-your-own-key model without Copilot sign-in.
- There are no automated tests of `media/graph.js` itself.

## Known issues
- **Explanations can invent facts.** See `agent-notes.md`. Check claims against the graph.
- **Incomplete graph seen once, unexplained.** A user screenshot of `tests/` showed 77 nodes
  and 10 refs (expected 97 and 22) with files unchanged. Possibly the warm-up retries
  stopped too early; not confirmed. Refresh rescans.
- Explain uses the first model offered, here a small one.
- A neighbouring File node's snippet includes sibling classes that are not neighbours.
- Hidden types (Method by default, also interfaces, structs, enums) are left out of the view
  and of Explain's list of symbols.
- An edit that shifts line numbers still redraws and resets focus.
- A save that changes code but not the graph keeps the old explanation on screen.
- Calls through untyped Python parameters have no reference edge.
- In one headless check the status line read "0/5 nodes" after focusing an unlinked node.
  Not seen in the real VS Code run, which did not use an unlinked node.
- `.vscode/launch.json` and `tasks.json` have uncommitted edits made outside the agent
  session; without `preLaunchTask`, F5 does not rebuild.

## Next steps
1. Close and restart the F5 window. In `tests/`, try Explain on `Graph`, and Explain link on
   `validate` to `Graph`. Check each claim.
2. Run Explain once on this repo.
3. Build "possibly unused", or list it in the README as a next step.
4. Update the context rule in `CLAUDE.md` to allow the codebase overview.
5. Decide on the `.vscode/` edits.
6. Merge `feature/explain` into `main`, then push it with the `pre-assessment` tag, or the
   README diff link will not resolve.

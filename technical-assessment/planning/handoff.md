# Handoff (2026-12-04)

## Current state
- Explain, the readability changes and the speed changes are implemented and
  committed on branch `feature/explain` (not pushed). Version is 0.10.0.
- Explain **works with a real model** (user's runs: GPT-4o mini through Copilot on `tests/`).
  The first answer, on `Graph`, contained false claims. A later one, on `validate`, matched
  the code.
- Definition of done is not fully met: model error, cancellation and trimming have not
  been seen with a real model.
- The 0.9.0 baseline is `1cc21ce` (`pre-assessment`). Uncommitted 1.0.0 work that predates
  the assessment is in `git stash`.

## What changed
| Area | Change | Main files |
| --- | --- | --- |
| Go to source | Button that opens the focused node's file and line | `src/navigation.ts` |
| Explain | Button, streaming panel, Stop, budget, cache, error messages | `src/ai/`, `media/graph.*`, `src/views/graphView.ts` |
| Output length | At most 100 words (requested in the prompt) | `src/ai/prompt.ts` |
| Scan scope | Skips `vendor/` and `*.min.js` | `src/extractors/symbols.ts` |
| Fitted view | Tighter layout matched to the panel's shape, larger nodes and labels | `media/graph.js` |
| First open | Retries from 250 ms, and continues while the graph is still changing | `src/graph/refresh.ts` |
| While starting | File nodes appear at once, with Explain disabled until symbols arrive | `graphView.ts`, `media/graph.js` |
| Saves | No redraw when the graph is unchanged, so focus and explanations survive | `src/graph/refresh.ts`, `graphView.ts` |
| Determinism | Fixed file and reference-lookup order; real files win over symlinks | `src/extractors/symbols.ts` |

## Verified
- Explain sends immediate neighbours only (earlier prompt sizes below were two hops).
- `npm test`: 51 passing (type check and lint included).
- Real view provider with a fake webview, cold start with Pylance (temporary test, removed):
  - `tests/`: 6 file nodes at 0.13 s, complete graph (97 nodes) at about 4.9 s.
  - This repo: first symbols at about 4.4 s, complete graph at about 8.1 s.
  - Both: no redraw across 8 rescans of unchanged files.
- Webview in headless Chrome with a fake host (script not kept): Explain button and panel
  states, text-only rendering, cancellation, errors. Last run before the retry changes,
  which did not touch the webview.
- Fit view on the `tests/` graph at 450x900: nodes 10 px to 20 px, labels now visible.
- Prompts built from real code (`tests/` and this repo): no absolute repo path.

## Not verified
- Whether the later `validate` run used the tightened prompt (it had nothing false).
- Go to source inside VS Code with the real webview.
- Stop, quota and model errors with a real model.
- The retry and no-redraw changes inside VS Code.
- Tree layouts with the new node scaling.
- Explanations with a reference cycle, very large function or trimmed context on real
  output (unit tests only).
- A bring-your-own-key model without Copilot sign-in.

## Known issues
- **Incomplete graph seen once, unexplained.** A user screenshot of `tests/` showed 77 nodes
  and 10 refs (expected 97 and 22), with calls such as `run_analysis` to `validate` missing,
  while the files were unchanged. Possibly the warm-up retries stopped too early; not
  confirmed.
- **Invented facts.** The user's run claimed a cycle between `run_analysis` and `validate`
  (only `run_analysis` calls `validate`) and heavy use of `Graph`. It also used backticks.
  The prompt is tightened, which reduces but cannot prevent this.
- Explain uses the first model offered, here a small one (GPT-4o mini).
- A neighbouring File node's snippet includes sibling classes that are not neighbours.
- Methods are hidden by default, so calls from or to methods are neither shown nor listed
  until Method is switched on.
- TypeScript interfaces, Go and Rust structs and enums are also hidden by default.
- Symbols still wait for the language server (about 5 s for Pylance); only files show
  sooner. The graph redraws once when symbols arrive, dropping any focus.
- A language server that stalls partway for more than about a second could still leave a
  partial graph until the next save or Refresh.
- An edit that shifts symbol line numbers still redraws and resets focus.
- A save that changes code but not the graph keeps the old explanation on screen without a
  note. Clicking Explain again uses the new code.
- Calls through untyped Python parameters have no reference edge
  (`bfs` to `Graph.neighbours`).
- `.vscode/launch.json` (edited outside the agent session) has no `preLaunchTask`, so F5
  does not rebuild. Run `npm run compile` first.

## Next steps
0. `features-plan.md`: scope is answered; the build and the codebase overview await a go.
1. Reload the F5 window, Explain `Graph` again, then `bfs` and `run_analysis`. Check each
   claim against the code.
2. Check first open and saving a file by eye.
3. Commit in small steps. Include `dist/extension.js` only in the last one. Decide whether
   the `.vscode/` changes belong.
4. Push the commits and the `pre-assessment` tag, or the README diff link will not resolve.
5. Later: symbols first then references, rescan only changed files, a file-level view that
   expands on click, keeping focus across redraws.

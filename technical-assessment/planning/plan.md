# Plan: "Explain this neighbourhood"

Status: **approved 2026-12-04**. Tasks 1 to 6 and 8 are done and committed. Task 7
(dogfooding) is partly done; see `handoff.md`. Later changes to this plan (immediate
neighbours only, a codebase overview, links) are in `decisions.md`.

Baseline: `1cc21ce` (tag `pre-assessment`, v0.9.0). On 2026-12-04 type check, lint and
13 tests passed.

## What the user gets

1. Click a node (existing drill-down focus).
2. Click **Explain** in the toolbar. It is enabled only while a node is focused.
3. A panel under the graph streams a short explanation: what the cluster does, how the
   pieces connect, and anything notable. **Stop** cancels it.
4. If context was cut to fit the budget, the panel says what was cut.

Nothing is sent to a model until Explain is clicked.

**No Copilot subscription needed.** The extension asks `vscode.lm` for any model, with no
vendor filter. You add one under **Chat: Manage Language Models** (a local Ollama model,
or your own provider key, which VS Code stores). The panel names the model used.

## Approach

```
webview: {explain, focusId, hiddenTypes, showRefs}
  -> graphView.ts         validate the message
  -> ai/subgraph.ts       (pure) 2-hop neighbourhood + facts
  -> ai/explain.ts        read snippets, pick model, stream, cancel, cache
       -> ai/prompt.ts    (pure) apply budget, build prompt
  -> webview: explainStart / explainChunk / explainDone / explainError
```

- **Neighbourhood:** same 2-hop rule as `applyFocus()` in `media/graph.js`, computed in
  the host. Hidden node types and hidden ref edges are left out of the prompt (confirmed).
- **Locations:** a side map `nodeId -> {uri, range}` kept in the host. The webview gets
  no file contents and no new data about nodes.
- **Facts computed in code, not guessed by the model:** reference counts (over the whole
  graph, not only the subgraph), cycles among `ref` edges, line counts of large symbols.
- **Budget (starting values, tune while dogfooding):** 24,000 characters in total, 2,000
  per snippet, 60 nodes. Truncate long snippets, then drop 2-hop nodes, then 1-hop
  nodes. The focus node is never dropped. A container whose children are included sends
  only its first lines, so code is not sent twice.
- **Model:** `vscode.lm.selectChatModels`, take the first model returned. The selector is
  injectable so tests can force "no model".
- **Cache:** in memory, keyed by (focus ID, graph version, hidden types, show refs).
  Only complete responses are cached.
- **Rendering:** `textContent` with `white-space: pre-wrap`. No markdown library.

## Behaviour in the failure cases

| Case | Behaviour |
| --- | --- |
| No model | Message: a model provider is needed (GitHub Copilot, or one added under Manage Language Models) |
| Consent refused, quota, or model error | Short message with the reason; partial text is marked incomplete |
| Focus node has no neighbours | Explain the single symbol and say it has no visible connections |
| Focus node no longer in the graph | "Graph changed, focus a node again" |
| Over budget | Trim as above and show what was dropped |
| Stop, refocus, reset, or rescan | Cancel the token; ignore late chunks by request ID |

## Tasks (one small commit each)

0. Spike (throwaway, not committed): with a non-Copilot model configured and no GitHub
   sign-in, check that `selectChatModels()` returns it and it streams a reply.
1. Planning docs. Exclude `technical-assessment/` and `tests/` in `.vscodeignore`.
2. Keep symbol locations in the extractor and store. Test.
3. `ai/subgraph.ts` with unit tests (hops, filters, cycles, counts, isolated node).
4. `ai/prompt.ts` with unit tests (truncation, drop order, hard budget, trim notice).
5. `ai/explain.ts` and message handling, with an integration test for "no model" and
   tests for cancellation and model error using a fake model.
6. Webview button, panel and Stop.
7. Dogfood on this repo and on `technical-assessment/pongtest.py`; tune the budget;
   record results.
8. README, CHANGELOG (0.10.0), `planning/handoff.md`.

`npm test` runs after each of tasks 2 to 6.

## Risks

| Risk | Mitigation |
| --- | --- |
| Unverified: that a bring-your-own-key model is visible to our extension without Copilot sign-in | Spike first (task 0). If it fails, stop and decide with you |
| No model is configured here yet; no Ollama, and about 2.7 GB RAM was free | You choose and add a model. A very small local model may explain poorly |
| `pongtest.py` is one 68-line file, and most of its links are module-level code the graph does not capture | Keep it as the small-neighbourhood case and report what it shows honestly |
| A rescan on every save resets focus (0.9 behaviour), interrupting an explanation | Cancel the stream, keep the text on screen marked as from the earlier graph |
| Ref edges are incomplete (capped at 400 symbols, depend on the language server) | Tell the model, and state it in the README |
| Prompt injection from comments or strings in code | Delimit code as data, give the model no tools, render as plain text |
| Source may contain secrets | Send only on click, only the neighbourhood; disclose in README |
| Absolute paths leak your username (node IDs contain them) | Prompt uses workspace-relative paths and short aliases; test for this |
| Unsaved edits make ranges stale | Note it in the panel when an included document is dirty |
| `dist/extension.js` is tracked and builds can rewrite it | Commit it only in the final release commit |
| Python symbols depend on Pylance being ready | Existing retry; Refresh if needed |

## Deliberately cutting

- Natural-language search (stretch; only after everything above is done and documented).
- API-key path, model picker, new settings.
- Markdown rendering, follow-up questions, chat history.
- Persisting the cache to disk.
- Preserving focus or positions across rescans, and other graph rendering changes.
- Refactoring existing code beyond what the feature needs.

## Answered (2026-12-04)

1. Hidden types stay out of the prompt.
2. It should work without Copilot (see above and the decision log).
3. The Python project is `technical-assessment/pongtest.py`.
4. Root `CLAUDE.md` added, kept untracked through `.git/info/exclude`.

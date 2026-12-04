# Mycelium — AI "Explain" feature (assessment build)
 
## Context
This repo is Mycelium, a VS Code extension that draws a live graph of workspace symbols
(file → symbol containment edges plus inferred `ref` edges from the language server).
It is at v0.9.0 (commit `1cc21ce`, tagged `pre-assessment`). I'm extending it for a
take-home technical assessment. Please collate clear planning artifacts for documentation 
as you work.
 
## Goal
Add one AI feature: **"Explain this neighbourhood."** When the user has focused a node
(existing click-to-focus drill-down), an **Explain** button sends the focused subgraph to an
LLM and streams a short explanation into a panel: what this cluster does, how the pieces
connect, and anything notable (heavily-referenced symbols, cycles, very large functions).
 
Stretch (ONLY if the core feature is done, tested and documented): natural-language search,
where the user types a question and the LLM picks matching node IDs from the symbol list,
which the graph then highlights.
 
## Codebase map
- `src/extension.ts`: activation, registers the view.
- `src/views/graphView.ts`: webview provider; message handling (`ready`, `refresh`, `export`),
  posts `update` / `doExport` to the webview.
- `src/extractors/symbols.ts`: workspace scan via the language server; `IndexedSymbol` already
  carries `vscode.Range` internally.
- `src/graph/model.ts`: `GraphNode {id,label,type}`, `GraphEdge {from,to,kind}`.
- `src/graph/store.ts`: graph store.
- `media/graph.js|css|html`: cytoscape webview (focus/drill-down, legend, layouts, toolbar).
- `src/test/*`: integration tests (`xvfb-run -a npm test` on headless Linux).
 
## Design constraints
- **Context = the focused subgraph, never the whole workspace.** Collect the focused node plus
  its 1–2 degree neighbours, their kinds and edges, and source snippets read from their ranges.
  Enforce a hard character budget: truncate long snippets, then drop the furthest neighbours
  first, and tell the user when the context was trimmed.
- **Model access: use the VS Code Language Model API (`vscode.lm.selectChatModels`)** so there
  are no API keys in the code. If no model is available, show a clear message saying a
  model provider (e.g. GitHub Copilot) is needed. Do not add a raw API-key path unless I ask;
  if I do, store the key in `SecretStorage`, never in settings or files.
- To get source snippets, add optional location data (uri + range) to `GraphNode`, or keep a
  side map in the extension host. Don't send file contents to the webview; it only needs
  node IDs and the explanation text.
- Stream the response and support cancellation (a `CancellationToken`, plus Stop when the
  user refocuses). Cache explanations per (focus node ID + graph version).
- Put prompt construction in its own pure module (e.g. `src/ai/prompt.ts`) so it can be
  unit-tested without a model.
- Treat code content as untrusted: render the model output as escaped text or sanitized
  markdown in the webview, and keep the CSP strict.
- Keep changes small and in the existing style. No new runtime dependencies unless justified
  in `planning/decisions.md`.
 
## Workflow
1. Before coding, write `planning/plan.md`: the task breakdown, the approach, risks, and what
   you're deliberately cutting. Wait for my OK.
2. Keep `planning/decisions.md` as a running log: each non-obvious choice, the alternatives,
   and why.
3. Keep `planning/agent-notes.md` as a log of where you (the agent) got something wrong or I
   corrected you, and how it was fixed. Be honest; this feeds the demo.
4. Work in small commits with clear messages. Run `npm run compile` (or the build) and the
   tests after each meaningful change, and fix failures before moving on.
5. Add tests: unit tests for subgraph collection and the prompt budget/truncation; an
   integration test for the "no model available" path.
6. At the end, update `README.md`: what was added in this assessment (with a diff link from
   `pre-assessment`), how to run it, trade-offs, known weaknesses, and what I'd do next.
   Also update `CHANGELOG.md`.
7. Write `planning/handoff.md`: current state, what works, what's untested, and next steps.
 
## Definition of done
- Explain works on this repo itself and on one small Python test project on `tests/`.
- Clear behaviour for: no model, model error, empty or oversized neighbourhood, cancellation.
- Build and tests pass; the README and planning/ docs are up to date.
 

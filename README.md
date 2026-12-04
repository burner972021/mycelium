# Mycelium 🍄

A live graph of every file and symbol in your workspace, right in the VS Code sidebar.

## Features 

- **Workspace graph** — files, symbols and inferred call/usage links
- **[NEW] ✦ Explain** — click a node or a link and a language model explains it
- **[NEW] Search** — find by name (**Ctrl+F** / **Cmd+F** in the graph view)
- **[NEW] Go to source** — open the focused symbol
- **Focus, filter, layouts** — click to drill down, toggle types in the legend
- **PNG export**

## Usage 

1. Open the **Mycelium** view from the activity bar.
2. Click a node to focus it; click the background to reset.
3. For **Explain**, sign in to GitHub Copilot or add a model under
   **Chat: Manage Language Models**.

Nothing is sent to a model until you click Explain. It then sends the selected symbols' source and a short codebase overview. It is rather token-efficient (a typical prompt on a repo of this size uses about 1k tokens!)

## What's new in 0.10.0 >w<

Built for a take-home assessment:
[`pre-assessment...main`](https://github.com/burner972021/mycelium/compare/pre-assessment...main).
Explain, search, go to source, and a faster, more readable graph.

**Trade-offs:** Mycelium uses VS Code's model API, so there are no API keys to manage. Yay!

**Limitations:** explanations mayyyy be wrong, and the quality of the reference links depends on user's language server.

## Settings 

| Setting | Default | What it does |
| --- | --- | --- |
| `mycelium.maxFiles` | `200` | Max source files scanned. |
| `mycelium.include` | `""` | Glob of files to include. |
| `mycelium.exclude` | `""` | Extra exclude glob. |
| `mycelium.inferReferences` | `true` | Draw call/usage links. |
| `mycelium.maxRefSymbols` | `400` | Cap on reference lookups (`0` disables). |

## Installation

```bash
npm install
npm run compile   # then press F5 in VS Code
npm test          # `xvfb-run -a npm test` on headless Linux
```

[`tests/`](tests/) is a small Python project for trying things out.
See the [CHANGELOG](CHANGELOG.md) for details.

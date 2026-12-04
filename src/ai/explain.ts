import * as path from 'path';
import * as vscode from 'vscode';
import { LineSpan } from '../graph/model';
import { GraphStore } from '../graph/store';
import { buildOverview } from './overview';
import { Budget, DEFAULT_BUDGET, buildPrompt } from './prompt';
import { Subgraph, collectSubgraph } from './subgraph';

export interface ExplainRequest {
  requestId: number;
  focusId: string;
  /** Present when explaining the edge from `focusId` to this node. */
  edgeTo?: string;
  hiddenTypes: string[];
  showRefs: boolean;
}

export type ExplainMessage =
  | { type: 'explainStart'; requestId: number; model: string; notes: string[] }
  | { type: 'explainChunk'; requestId: number; text: string }
  | { type: 'explainDone'; requestId: number }
  | { type: 'explainError'; requestId: number; message: string };

export type ModelSelector = () => Thenable<readonly vscode.LanguageModelChat[]>;

export const NO_MODEL_MESSAGE =
  'No language model is available. Explain needs a model provider such as GitHub Copilot ' +
  '(signed in), or a model added under “Chat: Manage Language Models”.';

interface CachedAnswer {
  model: string;
  notes: string[];
  text: string;
}

/** Validate a message from the webview; anything unexpected is ignored. */
export function parseExplainRequest(msg: unknown): ExplainRequest | undefined {
  const m = msg as Partial<ExplainRequest> | undefined;
  if (
    typeof m?.requestId !== 'number' ||
    typeof m.focusId !== 'string' ||
    typeof m.showRefs !== 'boolean' ||
    (m.edgeTo !== undefined && typeof m.edgeTo !== 'string') ||
    !Array.isArray(m.hiddenTypes) ||
    !m.hiddenTypes.every((t) => typeof t === 'string')
  ) {
    return undefined;
  }
  const { requestId, focusId, edgeTo, hiddenTypes, showRefs } = m;
  return { requestId, focusId, ...(edgeTo === undefined ? {} : { edgeTo }), hiddenTypes, showRefs };
}

/** `asRelativePath` returns absolute paths outside the workspace; don't send those. */
function safeLabel(label: string): string {
  return path.isAbsolute(label) ? path.basename(label) : label;
}

/** Children shorter than this stay readable inside their parent's snippet. */
const OWN_SNIPPET_LINES = 4;

/**
 * Read each node's source without sending code twice: a longer child is elided
 * from its parent and sent on its own, while a short one (a property, a one-line
 * callback) stays in the parent and gets no snippet.
 */
async function readSnippets(
  store: GraphStore,
  graph: Subgraph
): Promise<{ snippets: Map<string, string>; dirty: boolean }> {
  const included = new Set(graph.nodes.map((n) => n.id));
  const snippets = new Map<string, string>();
  let dirty = false;
  const isShort = (l: LineSpan) => l.endLine - l.startLine + 1 < OWN_SNIPPET_LINES;
  const focusId = graph.nodes[0].id;
  const inParent = new Set(
    graph.edges
      .filter((e) => e.kind !== 'ref' && included.has(e.from) && e.to !== focusId)
      .filter((e) => {
        const location = store.locations.get(e.to);
        return location !== undefined && isShort(location);
      })
      .map((e) => e.to)
  );

  for (const node of graph.nodes) {
    if (inParent.has(node.id)) {
      continue;
    }
    const location = store.locations.get(node.id);
    if (!location) {
      continue;
    }
    let doc: vscode.TextDocument;
    try {
      doc = await vscode.workspace.openTextDocument(location.uri);
    } catch {
      continue; // deleted or unreadable since the scan
    }
    dirty ||= doc.isDirty;

    const children = graph.edges
      .filter((e) => e.kind !== 'ref' && e.from === node.id && included.has(e.to))
      .map((e) => store.locations.get(e.to))
      .filter((l) => l !== undefined)
      .filter((l) => !isShort(l));
    const lines: string[] = [];
    const last = Math.min(location.endLine, doc.lineCount - 1);
    let eliding = false;
    for (let i = location.startLine; i <= last; i++) {
      // A child starting on the parent's first line keeps that line readable.
      const inChild =
        i > location.startLine && children.some((c) => i >= c.startLine && i <= c.endLine);
      if (!inChild) {
        lines.push(doc.lineAt(i).text);
      } else if (!eliding) {
        lines.push('  … [shown separately]');
      }
      eliding = inChild;
    }
    snippets.set(node.id, lines.join('\n'));
  }
  return { snippets, dirty };
}

/** The README at the root of the workspace folder holding `uri`, if any. */
async function readReadme(uri: vscode.Uri | undefined): Promise<string> {
  const folder = uri && vscode.workspace.getWorkspaceFolder(uri);
  if (!folder) {
    return '';
  }
  const readme = vscode.Uri.joinPath(folder.uri, 'README.md');
  try {
    // A symlink in an untrusted repository could point at any file on disk.
    if ((await vscode.workspace.fs.stat(readme)).type !== vscode.FileType.File) {
      return '';
    }
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(readme));
  } catch {
    return '';
  }
}

function describeError(err: unknown): string {
  const reason = err instanceof Error ? err.message : String(err);
  if (err instanceof vscode.LanguageModelError) {
    if (err.code === vscode.LanguageModelError.NoPermissions.name) {
      return 'Mycelium was not given permission to use the language model.';
    }
    if (err.code === vscode.LanguageModelError.Blocked.name) {
      return `The model request was blocked (quota or content filter): ${reason}`;
    }
  }
  return `The model request failed: ${reason}`;
}

export class Explainer {
  private cache = new Map<string, CachedAnswer>();
  private cacheVersion = -1;

  constructor(
    private readonly selectModels: ModelSelector = () => vscode.lm.selectChatModels(),
    private readonly budget: Budget = DEFAULT_BUDGET
  ) {}

  /**
   * Explain the neighbourhood of `request.focusId`, reporting progress through
   * `post`. Posts nothing further once `token` is cancelled. Never throws.
   */
  async explain(
    store: GraphStore,
    version: number,
    request: ExplainRequest,
    post: (message: ExplainMessage) => void,
    token: vscode.CancellationToken
  ): Promise<void> {
    const { requestId } = request;
    const send = (message: ExplainMessage) => {
      if (!token.isCancellationRequested) {
        post(message);
      }
    };
    const fail = (message: string) => send({ type: 'explainError', requestId, message });

    try {
      if (version !== this.cacheVersion) {
        this.cache.clear();
        this.cacheVersion = version;
      }
      const key = JSON.stringify([
        request.focusId,
        request.edgeTo ?? null,
        [...request.hiddenTypes].sort(),
        request.showRefs,
      ]);
      const cached = this.cache.get(key);
      if (cached) {
        const { model, notes, text } = cached;
        send({ type: 'explainStart', requestId, model, notes });
        send({ type: 'explainChunk', requestId, text });
        send({ type: 'explainDone', requestId });
        return;
      }

      const graph = collectSubgraph({
        nodes: store.nodes,
        edges: store.edges,
        spans: store.locations,
        focusId: request.focusId,
        edgeTo: request.edgeTo,
        hiddenTypes: new Set(request.hiddenTypes),
        showRefs: request.showRefs,
      });
      if (!graph) {
        fail('The graph has changed. Select the node or link again.');
        return;
      }
      graph.nodes = graph.nodes.map((n) => ({ ...n, label: safeLabel(n.label) }));

      const [model] = await this.selectModels();
      if (!model) {
        fail(NO_MODEL_MESSAGE);
        return;
      }

      const { snippets, dirty } = await readSnippets(store, graph);
      const nodes = new Map(
        [...store.nodes].map(([id, n]) => [id, { ...n, label: safeLabel(n.label) }])
      );
      const overview = buildOverview(
        nodes,
        store.edges,
        await readReadme(store.locations.get(request.focusId)?.uri)
      );
      const prompt = buildPrompt(graph, snippets, this.budget, overview, request.edgeTo);
      const notes: string[] = [];
      if (prompt.truncated || prompt.dropped) {
        notes.push(
          `Context was trimmed to fit: ${prompt.truncated} snippet(s) shortened, ` +
            `${prompt.dropped} of ${graph.nodes.length} symbol(s) left out.`
        );
      }
      if (dirty) {
        notes.push('Some files have unsaved changes, so snippets may be misaligned.');
      }
      if (token.isCancellationRequested) {
        return;
      }
      send({ type: 'explainStart', requestId, model: model.name, notes });

      const response = await model.sendRequest(
        [vscode.LanguageModelChatMessage.User(prompt.text)],
        { justification: 'Mycelium explains the code around the symbol you focused.' },
        token
      );
      let text = '';
      for await (const chunk of response.text) {
        if (token.isCancellationRequested) {
          return;
        }
        text += chunk;
        send({ type: 'explainChunk', requestId, text: chunk });
      }
      if (token.isCancellationRequested) {
        return;
      }
      if (!text.trim()) {
        fail('The model returned an empty response.');
        return;
      }
      this.cache.set(key, { model: model.name, notes, text });
      send({ type: 'explainDone', requestId });
    } catch (err) {
      fail(describeError(err));
    }
  }
}

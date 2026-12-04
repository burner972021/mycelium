import * as vscode from 'vscode';
import { Explainer, ExplainRequest, parseExplainRequest } from '../ai/explain';
import { GraphStore } from '../graph/store';
import { GraphData, loadGraph, saveGraph } from '../graph/cache';
import { graphSignature, nextWarmupDelay } from '../graph/refresh';
import { openSource } from '../navigation';
import { extractFileSymbols, extractWorkspaceSymbols, fileOnlyGraph } from '../extractors/symbols';

function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

export class MyceliumGraphView implements vscode.WebviewViewProvider {
  private _view?: vscode.WebviewView;
  private _store = new GraphStore();
  private _scanning = false;
  private _warmupAttempt = 0;
  private _warmedUp = false;
  private _retryTimer?: ReturnType<typeof setTimeout>;
  // What the webview last drew; undefined forces the next scan to be sent.
  private _signature?: string;
  // Set while last session's graph is on screen, waiting for the scan to catch up.
  private _cached?: { signature: string; latest?: string };
  private _savedSignature?: string;
  private _updateTimer?: ReturnType<typeof setTimeout>;
  private _rescanQueued = false;
  private _version = 0;
  private _explainer = new Explainer();
  private _explaining?: vscode.CancellationTokenSource;

  constructor(private readonly context: vscode.ExtensionContext) {}

  async resolveWebviewView(view: vscode.WebviewView) {
    this._view = view;

    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };

    view.webview.html = await this.getHtml(view.webview);

    view.webview.onDidReceiveMessage(
      async (msg) => {
        switch (msg?.type) {
          case 'ready':
          case 'refresh':
            await this.refresh();
            break;
          case 'export':
            await this.saveExport(msg.data);
            break;
          case 'explain': {
            const request = parseExplainRequest(msg);
            if (request) {
              await this.explain(request);
            }
            break;
          }
          case 'focus':
            this.setFocused(msg.focused === true);
            break;
          case 'openSource':
            await openSource(this._store, msg.id);
            break;
          case 'explainCancel':
            this.cancelExplain();
            break;
        }
      },
      undefined,
      this.context.subscriptions
    );

    // Keep the graph in sync, debounced so bursts of saves coalesce into one
    // scan. In workspace mode the whole-folder graph doesn't change when you
    // merely switch tabs, so we only rescan on tab-switch for the single-file
    // (no folder open) view — that avoids a costly full rescan per tab-switch.
    this.context.subscriptions.push(
      vscode.window.onDidChangeActiveTextEditor(() => {
        if (!vscode.workspace.workspaceFolders?.length) {
          this.scheduleUpdate();
        }
      }),
      vscode.workspace.onDidSaveTextDocument(() => this.scheduleUpdate()),
      // Re-scan when the user changes any Mycelium setting.
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('mycelium')) {
          this.scheduleUpdate();
        }
      })
    );

    view.onDidDispose(() => {
      this.setFocused(false);
      this.cancelExplain();
      clearTimeout(this._retryTimer);
    });

    // If the view becomes visible and we never managed to render anything
    // (e.g. it was opened before the workspace finished loading), scan again.
    view.onDidChangeVisibility(() => {
      if (!view.visible) {
        this.setFocused(false);
      }
      if (view.visible && this._store.toJSON().nodes.length === 0) {
        this.refresh();
      }
    });
  }

  /** Stream an explanation of the focused neighbourhood to the webview. */
  private async explain(request: ExplainRequest) {
    this.cancelExplain();
    const source = new vscode.CancellationTokenSource();
    this._explaining = source;
    try {
      await this._explainer.explain(
        this._store,
        this._version,
        request,
        (message) => this._view?.webview.postMessage(message),
        source.token
      );
    } finally {
      if (this._explaining === source) {
        this._explaining = undefined;
      }
      source.dispose();
    }
  }

  private cancelExplain() {
    this._explaining?.cancel();
    this._explaining = undefined;
  }

  /** Re-run the symbol scan and push the new graph to the webview. */
  refresh() {
    // The webview is waiting for a reply, so send the graph even if unchanged.
    this._signature = undefined;
    this._cached = undefined;
    this._warmupAttempt = 0;
    this._warmedUp = false;
    return this.update();
  }

  /** Coalesce frequent triggers (saves, tab-switches) into a single scan. */
  private scheduleUpdate(delay = 350) {
    if (this._updateTimer) {
      clearTimeout(this._updateTimer);
    }
    this._updateTimer = setTimeout(() => {
      this._updateTimer = undefined;
      this.update();
    }, delay);
  }

  /** Drives the `when` clause of the search keybinding in package.json. */
  private setFocused(focused: boolean) {
    vscode.commands.executeCommand('setContext', 'mycelium.graphFocused', focused);
  }

  /** Put the cursor in the graph's search box. */
  focusSearch() {
    this._view?.show();
    this._view?.webview.postMessage({ type: 'focusSearch' });
  }

  /** Ask the webview to render and return a PNG of the current graph. */
  exportGraph() {
    if (!this._view) {
      vscode.window.showWarningMessage('Mycelium: open the graph view first.');
      return;
    }
    this._view.webview.postMessage({ type: 'doExport' });
  }

  /**
   * Send the graph if it differs from what's drawn, and say whether it did.
   * `loading` marks a stand-in graph that has no symbols yet.
   */
  private post(store: GraphStore, note: string, empty: string, loading = false): boolean {
    const data = store.toJSON();
    // Redrawing costs a layout and resets focus, so only do it for a change.
    const signature = graphSignature(data, note, empty, String(loading));
    if (signature === this._signature) {
      return false;
    }
    this._signature = signature;
    this.cancelExplain();
    this._view?.webview.postMessage({ type: 'update', data, note, empty, loading });
    return true;
  }

  private postFilesOnly(files: vscode.Uri[]) {
    this.post(fileOnlyGraph(files), 'waiting for the language server…', '', true);
  }

  /** Draw the graph saved last session, if any, while the first scan runs. */
  private postCached() {
    const data = loadGraph(this.context.workspaceState);
    if (!data) {
      return;
    }
    this._cached = { signature: graphSignature(data) };
    this._savedSignature = this._cached.signature;
    // `loading` keeps actions that need fresh source locations disabled.
    this._view?.webview.postMessage({
      type: 'update',
      data,
      note: 'cached graph, refreshing…',
      empty: '',
      loading: true,
    });
  }

  /**
   * Decide what to do with a scan while the cached graph is shown. Returns false
   * once it should be drawn as usual; until then the cached graph stays, so a
   * half-started language server can't replace it with a partial one.
   */
  private holdCached(data: GraphData, note: string, scanned: number): boolean {
    const cached = this._cached;
    if (!cached) {
      return false;
    }
    const signature = graphSignature(data);
    if (signature === cached.signature) {
      // Nothing changed: enable the actions without redrawing.
      this._cached = undefined;
      this._warmedUp = true;
      this._signature = graphSignature(data, note, '', 'false');
      this._view?.webview.postMessage({ type: 'fresh', note });
      return true;
    }
    const changed = signature !== cached.latest;
    cached.latest = signature;
    const stillStarting =
      scanned > 0 &&
      nextWarmupDelay(this._warmupAttempt, data.nodes.length, changed) !== undefined;
    if (!stillStarting) {
      this._cached = undefined;
    }
    return stillStarting;
  }

  private async update() {
    if (!this._view) {
      return;
    }
    // A scan is already running; remember to run once more when it finishes so
    // we don't drop the change that triggered this call.
    if (this._scanning) {
      this._rescanQueued = true;
      return;
    }
    this._scanning = true;
    let nodeCount = 0;
    let changed = false;
    let scanned = 0;
    let hasFolder = false;
    let files: vscode.Uri[] = [];
    // Nothing with symbols has been shown yet.
    const firstLoad = this._store.nodes.size === 0;
    try {
      const store = new GraphStore();
      let note = '';

      const folders = vscode.workspace.workspaceFolders;
      if (firstLoad && !this._warmedUp && this._warmupAttempt === 0 && folders?.length) {
        this.postCached();
      }
      if (folders && folders.length > 0) {
        // Workspace open: scan every source file in the folder(s).
        hasFolder = true;
        const cfg = vscode.workspace.getConfiguration('mycelium');
        const result = await extractWorkspaceSymbols(store, {
          maxFiles: cfg.get<number>('maxFiles', 200),
          include: cfg.get<string>('include', ''),
          exclude: cfg.get<string>('exclude', ''),
          inferReferences: cfg.get<boolean>('inferReferences', true),
          maxRefSymbols: cfg.get<number>('maxRefSymbols', 400),
          onFiles: (uris) => {
            files = uris;
            // Show something straight away; symbols can take seconds.
            const first = firstLoad && !this._warmedUp && this._warmupAttempt === 0;
            if (first && !this._cached && uris.length) {
              this.postFilesOnly(uris);
            }
          },
        });
        scanned = result.scanned;
        if (result.total > result.scanned) {
          note = `showing first ${result.scanned} of ${result.total} files`;
        }
      } else {
        // No workspace folder (a single loose file): scan the active editor.
        const editor = vscode.window.activeTextEditor;
        if (editor) {
          await extractFileSymbols(store, editor.document.uri);
        }
      }

      // Always keep the newest scan: line ranges and source can differ even when
      // the drawn graph doesn't, so cached explanations are dropped too.
      this._store = store;
      this._version++;
      nodeCount = store.nodes.size;
      const held = this._cached?.latest;
      if (this.holdCached(store.toJSON(), note, scanned)) {
        changed = this._cached !== undefined && this._cached.latest !== held;
      } else {
        // No symbols yet, but more retries to come: keep showing the files.
        const waiting =
          nodeCount === 0 &&
          files.length > 0 &&
          !this._warmedUp &&
          nextWarmupDelay(this._warmupAttempt, 0, true) !== undefined;
        if (waiting) {
          this.postFilesOnly(files);
        } else {
          // Tell the webview how to phrase an empty graph so it isn't just blank.
          const empty = nodeCount === 0
            ? hasFolder
              ? scanned === 0
                ? 'No source files found in this workspace.'
                : 'No symbols found yet — language servers may still be starting.'
              : 'Open a folder, or focus a file with symbols, to see its graph.'
            : '';
          changed = this.post(store, note, empty);
        }
      }
    } finally {
      this._scanning = false;
      // Flush a queued rescan requested while we were busy.
      if (this._rescanQueued) {
        this._rescanQueued = false;
        setTimeout(() => this.update(), 0);
      }
    }

    // Language servers are usually cold on first open; scan again until the graph
    // settles, so it appears (and completes) without a manual refresh.
    if (!this._warmedUp && scanned > 0) {
      const delay = nextWarmupDelay(this._warmupAttempt, nodeCount, changed);
      clearTimeout(this._retryTimer);
      if (delay === undefined) {
        this._warmedUp = true;
      } else {
        this._warmupAttempt++;
        this._retryTimer = setTimeout(() => this.update(), delay);
      }
    }

    // Save only a settled graph from a folder, for next time.
    if (hasFolder && this._warmedUp && nodeCount > 0) {
      const data = this._store.toJSON();
      const signature = graphSignature(data);
      if (signature !== this._savedSignature) {
        this._savedSignature = signature;
        await saveGraph(this.context.workspaceState, data);
      }
    }
  }

  private async saveExport(dataUrl: string) {
    const match = /^data:.*?;base64,(.*)$/s.exec(dataUrl ?? '');
    if (!match) {
      vscode.window.showErrorMessage('Mycelium: could not read the exported image data.');
      return;
    }
    const bytes = Buffer.from(match[1], 'base64');

    const target = await vscode.window.showSaveDialog({
      title: 'Export Mycelium Graph',
      filters: { Images: ['png'] },
      saveLabel: 'Export',
      defaultUri: vscode.Uri.file('mycelium-graph.png'),
    });
    if (!target) {
      return;
    }

    await vscode.workspace.fs.writeFile(target, bytes);
    vscode.window.showInformationMessage(`Mycelium: graph exported to ${target.fsPath}`);
  }

  private async getHtml(webview: vscode.Webview): Promise<string> {
    const nonce = getNonce();
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'graph.js')
    );
    const searchUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'search.js')
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'graph.css')
    );
    const vendorUri = (file: string) =>
      webview
        .asWebviewUri(
          vscode.Uri.joinPath(this.context.extensionUri, 'media', 'vendor', file)
        )
        .toString();
    const csp = [
      `default-src 'none';`,
      `img-src ${webview.cspSource} https: data:;`,
      `script-src 'nonce-${nonce}';`,
      `style-src ${webview.cspSource} 'unsafe-inline';`,
      `font-src ${webview.cspSource};`,
    ].join(' ');

    const templateUri = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'graph.html');
    const template = new TextDecoder().decode(
      await vscode.workspace.fs.readFile(templateUri)
    );

    return template
      .replace(/{{csp}}/g, csp)
      .replace(/{{nonce}}/g, nonce)
      .replace(/{{scriptUri}}/g, scriptUri.toString())
      .replace(/{{searchUri}}/g, searchUri.toString())
      .replace(/{{styleUri}}/g, styleUri.toString())
      .replace(/{{cytoscapeUri}}/g, vendorUri('cytoscape.min.js'))
      .replace(/{{dagreUri}}/g, vendorUri('dagre.min.js'))
      .replace(/{{cytoscapeDagreUri}}/g, vendorUri('cytoscape-dagre.js'))
      .replace(/{{layoutBaseUri}}/g, vendorUri('layout-base.js'))
      .replace(/{{coseBaseUri}}/g, vendorUri('cose-base.js'))
      .replace(/{{fcoseUri}}/g, vendorUri('cytoscape-fcose.js'));
  }
}

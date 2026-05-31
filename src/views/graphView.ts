import * as vscode from 'vscode';
import { GraphStore } from '../graph/store';
import { extractFileSymbols, extractWorkspaceSymbols } from '../extractors/symbols';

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
  private _emptyRetries = 0;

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
            await this.update();
            break;
          case 'export':
            await this.saveExport(msg.data);
            break;
        }
      },
      undefined,
      this.context.subscriptions
    );

    // Keep the graph in sync: rescan on save and when the active editor
    // changes. We avoid rescanning on every keystroke since a workspace scan
    // is comparatively expensive.
    this.context.subscriptions.push(
      vscode.window.onDidChangeActiveTextEditor(() => this.update()),
      vscode.workspace.onDidSaveTextDocument(() => this.update())
    );

    // If the view becomes visible and we never managed to render anything
    // (e.g. it was opened before the workspace finished loading), scan again.
    view.onDidChangeVisibility(() => {
      if (view.visible && this._store.toJSON().nodes.length === 0) {
        this._emptyRetries = 0;
        this.update();
      }
    });
  }

  /** Re-run the symbol scan and push the new graph to the webview. */
  refresh() {
    this._emptyRetries = 0;
    return this.update();
  }

  /** Ask the webview to render and return a PNG of the current graph. */
  exportGraph() {
    if (!this._view) {
      vscode.window.showWarningMessage('Mycelium: open the graph view first.');
      return;
    }
    this._view.webview.postMessage({ type: 'doExport' });
  }

  private async update() {
    if (!this._view || this._scanning) {
      return;
    }
    this._scanning = true;
    let nodeCount = 0;
    let scanned = 0;
    try {
      const store = new GraphStore();
      let note = '';

      const folders = vscode.workspace.workspaceFolders;
      if (folders && folders.length > 0) {
        // Workspace open: scan every source file in the folder(s).
        const result = await extractWorkspaceSymbols(store);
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

      this._store = store;
      const data = store.toJSON();
      nodeCount = data.nodes.length;
      this._view.webview.postMessage({ type: 'update', data, note });
    } finally {
      this._scanning = false;
    }

    // Language servers are usually cold on first open and return no symbols;
    // retry a few times so the graph appears without a manual refresh.
    if (nodeCount === 0 && scanned > 0 && this._emptyRetries < 5) {
      this._emptyRetries++;
      setTimeout(() => this.update(), 1000);
    } else if (nodeCount > 0) {
      this._emptyRetries = 0;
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
      .replace(/{{styleUri}}/g, styleUri.toString())
      .replace(/{{cytoscapeUri}}/g, vendorUri('cytoscape.min.js'))
      .replace(/{{dagreUri}}/g, vendorUri('dagre.min.js'))
      .replace(/{{cytoscapeDagreUri}}/g, vendorUri('cytoscape-dagre.js'))
      .replace(/{{layoutBaseUri}}/g, vendorUri('layout-base.js'))
      .replace(/{{coseBaseUri}}/g, vendorUri('cose-base.js'))
      .replace(/{{fcoseUri}}/g, vendorUri('cytoscape-fcose.js'));
  }
}

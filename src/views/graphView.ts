import * as vscode from 'vscode';
import { GraphStore } from '../graph/store';
import { extractSymbols } from '../extractors/symbols';

export class MyceliumGraphView implements vscode.WebviewViewProvider {
  private _view?: vscode.WebviewView;
  private _store = new GraphStore();

  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(view: vscode.WebviewView) {
    this._view = view;

    // Enable scripts in the webview
    view.webview.options = {
      enableScripts: true
    };

    // Inline HTML
    view.webview.html = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Mycelium Graph</title>
        <style>
          html, body { width: 100%; height: 100%; margin: 0; }
          #cy { width: 100%; height: 100%; position: absolute; top: 0; left: 0; }
        </style>
      </head>
      <body>
        <div id="cy"></div>
        <script src="https://unpkg.com/cytoscape@3.26.0/dist/cytoscape.min.js"></script>
        <script src="https://unpkg.com/dagre@0.8.5/dist/dagre.min.js"></script>
        <script src="https://unpkg.com/cytoscape-dagre@2.3.0/cytoscape-dagre.js"></script>
        <script>
          const vscode = acquireVsCodeApi();

          const cy = cytoscape({
            container: document.getElementById('cy'),
            elements: [],
            style: [
              { selector: 'node', style: { 'label': 'data(label)', 'background-color': '#61bffc' } },
              { selector: 'edge', style: { 'width': 2, 'line-color': '#ccc', 'target-arrow-color': '#ccc', 'target-arrow-shape': 'triangle' } }
            ],
            layout: { name: 'dagre', rankDir: 'TB' }
          });

          window.addEventListener('message', event => {
            const msg = event.data;
            if (msg.type === 'update') {
              cy.elements().remove();
              const nodes = msg.data.nodes.map(n => ({ data: { id: n.id, label: n.label } }));
              const edges = msg.data.edges;
              cy.add(nodes.concat(edges));
              cy.layout({ name: 'dagre', rankDir: 'TB' }).run();
            }
          });
        </script>
      </body>
      </html>
    `;

    // Update function to send graph data to the webview
    const update = async () => {
      if (!this._view) return;

      this._store = new GraphStore();
      const editor = vscode.window.activeTextEditor;
      if (!editor) return;

      await extractSymbols(this._store, editor.document);

      this._view.webview.postMessage({ type: 'update', data: this._store.toJSON() });
    };

    // Trigger updates when the active editor or document changes
    vscode.window.onDidChangeActiveTextEditor(update);
    vscode.workspace.onDidChangeTextDocument(update);

    // Initial update
    update();
  }
}

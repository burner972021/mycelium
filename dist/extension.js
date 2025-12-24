"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var vscode3 = __toESM(require("vscode"));

// src/views/graphView.ts
var vscode2 = __toESM(require("vscode"));

// src/graph/store.ts
var GraphStore = class {
  constructor() {
    this.nodes = /* @__PURE__ */ new Map();
    this.edges = [];
  }
  addNode(node) {
    this.nodes.set(node.id, node);
  }
  addEdge(edge) {
    this.edges.push(edge);
  }
  toJSON() {
    return {
      nodes: Array.from(this.nodes.values()).map((n) => ({
        data: { id: n.id, label: n.label }
      })),
      edges: this.edges.map((e) => ({
        data: {
          id: `${e.from}_${e.to}`,
          // unique edge ID
          source: e.from,
          target: e.to
        }
      }))
    };
  }
};

// src/extractors/symbols.ts
var vscode = __toESM(require("vscode"));
async function extractSymbols(store, document) {
  const symbols = await vscode.commands.executeCommand(
    "vscode.executeDocumentSymbolProvider",
    document.uri
  );
  if (!symbols) return;
  function walk(sym, parent) {
    const id = `${sym.kind}:${sym.name}:${sym.range.start.line}`;
    store.addNode({ id, label: sym.name, type: "symbol" });
    if (parent) store.addEdge({ from: parent, to: id });
    sym.children.forEach((c) => walk(c, id));
  }
  symbols.forEach((s) => walk(s));
}

// src/views/graphView.ts
var MyceliumGraphView = class {
  constructor(context) {
    this.context = context;
    this._store = new GraphStore();
  }
  resolveWebviewView(view) {
    this._view = view;
    view.webview.options = {
      enableScripts: true
    };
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
    const update = async () => {
      if (!this._view) return;
      this._store = new GraphStore();
      const editor = vscode2.window.activeTextEditor;
      if (!editor) return;
      await extractSymbols(this._store, editor.document);
      this._view.webview.postMessage({ type: "update", data: this._store.toJSON() });
    };
    vscode2.window.onDidChangeActiveTextEditor(update);
    vscode2.workspace.onDidChangeTextDocument(update);
    update();
  }
};

// src/extension.ts
function activate(context) {
  const provider = new MyceliumGraphView(context);
  context.subscriptions.push(
    vscode3.window.registerWebviewViewProvider("mycelium.graphView", provider)
  );
}
function deactivate() {
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
//# sourceMappingURL=extension.js.map

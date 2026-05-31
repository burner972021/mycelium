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
        data: { id: n.id, label: n.label, type: n.type }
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
var fs = __toESM(require("fs"));
var vscode = __toESM(require("vscode"));
var SOURCE_GLOB = "**/*.{ts,tsx,js,jsx,mjs,cjs,py,java,c,h,cpp,hpp,cc,cs,go,rb,rs,php,swift,kt,kts,scala,vue,svelte}";
var EXCLUDE_GLOB = "**/{node_modules,.git,dist,out,.vscode-test,bower_components}/**";
var DEFAULT_MAX_FILES = 200;
var SCAN_CONCURRENCY = 12;
async function runPool(items, limit, fn) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      await fn(items[next++]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
async function getDocumentSymbols(uri) {
  try {
    return await vscode.commands.executeCommand(
      "vscode.executeDocumentSymbolProvider",
      uri
    );
  } catch {
    return void 0;
  }
}
function walk(store, fileId, sym, parent) {
  const id = `${fileId}#${sym.kind}:${sym.name}:${sym.range.start.line}`;
  const type = vscode.SymbolKind[sym.kind] ?? "Symbol";
  store.addNode({ id, label: sym.name, type });
  store.addEdge({ from: parent, to: id });
  sym.children.forEach((c) => walk(store, fileId, c, id));
}
async function extractFileSymbols(store, uri) {
  const symbols = await getDocumentSymbols(uri);
  if (!symbols || symbols.length === 0) {
    return false;
  }
  const fileId = `file:${uri.fsPath}`;
  store.addNode({ id: fileId, label: vscode.workspace.asRelativePath(uri), type: "File" });
  symbols.forEach((s) => walk(store, fileId, s, fileId));
  return true;
}
async function extractFromFiles(store, uris, maxFiles = DEFAULT_MAX_FILES) {
  const seen = /* @__PURE__ */ new Set();
  const unique = [];
  for (const uri of uris) {
    let real = uri.fsPath;
    try {
      real = fs.realpathSync(uri.fsPath);
    } catch {
    }
    if (seen.has(real)) {
      continue;
    }
    seen.add(real);
    unique.push(uri);
  }
  const slice = unique.slice(0, maxFiles);
  await runPool(slice, SCAN_CONCURRENCY, (uri) => extractFileSymbols(store, uri));
  return { scanned: slice.length, total: unique.length };
}
async function extractWorkspaceSymbols(store, maxFiles = DEFAULT_MAX_FILES) {
  const uris = await vscode.workspace.findFiles(SOURCE_GLOB, EXCLUDE_GLOB);
  return extractFromFiles(store, uris, maxFiles);
}

// src/views/graphView.ts
function getNonce() {
  let text = "";
  const possible = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
var MyceliumGraphView = class {
  constructor(context) {
    this.context = context;
    this._store = new GraphStore();
    this._scanning = false;
    this._emptyRetries = 0;
  }
  async resolveWebviewView(view) {
    this._view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode2.Uri.joinPath(this.context.extensionUri, "media")]
    };
    view.webview.html = await this.getHtml(view.webview);
    view.webview.onDidReceiveMessage(
      async (msg) => {
        switch (msg?.type) {
          case "ready":
          case "refresh":
            await this.update();
            break;
          case "export":
            await this.saveExport(msg.data);
            break;
        }
      },
      void 0,
      this.context.subscriptions
    );
    this.context.subscriptions.push(
      vscode2.window.onDidChangeActiveTextEditor(() => this.update()),
      vscode2.workspace.onDidSaveTextDocument(() => this.update())
    );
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
      vscode2.window.showWarningMessage("Mycelium: open the graph view first.");
      return;
    }
    this._view.webview.postMessage({ type: "doExport" });
  }
  async update() {
    if (!this._view || this._scanning) {
      return;
    }
    this._scanning = true;
    let nodeCount = 0;
    let scanned = 0;
    try {
      const store = new GraphStore();
      let note = "";
      const folders = vscode2.workspace.workspaceFolders;
      if (folders && folders.length > 0) {
        const result = await extractWorkspaceSymbols(store);
        scanned = result.scanned;
        if (result.total > result.scanned) {
          note = `showing first ${result.scanned} of ${result.total} files`;
        }
      } else {
        const editor = vscode2.window.activeTextEditor;
        if (editor) {
          await extractFileSymbols(store, editor.document.uri);
        }
      }
      this._store = store;
      const data = store.toJSON();
      nodeCount = data.nodes.length;
      this._view.webview.postMessage({ type: "update", data, note });
    } finally {
      this._scanning = false;
    }
    if (nodeCount === 0 && scanned > 0 && this._emptyRetries < 5) {
      this._emptyRetries++;
      setTimeout(() => this.update(), 1e3);
    } else if (nodeCount > 0) {
      this._emptyRetries = 0;
    }
  }
  async saveExport(dataUrl) {
    const match = /^data:.*?;base64,(.*)$/s.exec(dataUrl ?? "");
    if (!match) {
      vscode2.window.showErrorMessage("Mycelium: could not read the exported image data.");
      return;
    }
    const bytes = Buffer.from(match[1], "base64");
    const target = await vscode2.window.showSaveDialog({
      title: "Export Mycelium Graph",
      filters: { Images: ["png"] },
      saveLabel: "Export",
      defaultUri: vscode2.Uri.file("mycelium-graph.png")
    });
    if (!target) {
      return;
    }
    await vscode2.workspace.fs.writeFile(target, bytes);
    vscode2.window.showInformationMessage(`Mycelium: graph exported to ${target.fsPath}`);
  }
  async getHtml(webview) {
    const nonce = getNonce();
    const scriptUri = webview.asWebviewUri(
      vscode2.Uri.joinPath(this.context.extensionUri, "media", "graph.js")
    );
    const styleUri = webview.asWebviewUri(
      vscode2.Uri.joinPath(this.context.extensionUri, "media", "graph.css")
    );
    const vendorUri = (file) => webview.asWebviewUri(
      vscode2.Uri.joinPath(this.context.extensionUri, "media", "vendor", file)
    ).toString();
    const csp = [
      `default-src 'none';`,
      `img-src ${webview.cspSource} https: data:;`,
      `script-src 'nonce-${nonce}';`,
      `style-src ${webview.cspSource} 'unsafe-inline';`,
      `font-src ${webview.cspSource};`
    ].join(" ");
    const templateUri = vscode2.Uri.joinPath(this.context.extensionUri, "media", "graph.html");
    const template = new TextDecoder().decode(
      await vscode2.workspace.fs.readFile(templateUri)
    );
    return template.replace(/{{csp}}/g, csp).replace(/{{nonce}}/g, nonce).replace(/{{scriptUri}}/g, scriptUri.toString()).replace(/{{styleUri}}/g, styleUri.toString()).replace(/{{cytoscapeUri}}/g, vendorUri("cytoscape.min.js")).replace(/{{dagreUri}}/g, vendorUri("dagre.min.js")).replace(/{{cytoscapeDagreUri}}/g, vendorUri("cytoscape-dagre.js")).replace(/{{layoutBaseUri}}/g, vendorUri("layout-base.js")).replace(/{{coseBaseUri}}/g, vendorUri("cose-base.js")).replace(/{{fcoseUri}}/g, vendorUri("cytoscape-fcose.js"));
  }
};

// src/extension.ts
function activate(context) {
  const provider = new MyceliumGraphView(context);
  context.subscriptions.push(
    vscode3.window.registerWebviewViewProvider("mycelium.graphView", provider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    vscode3.commands.registerCommand("mycelium.refresh", () => provider.refresh()),
    vscode3.commands.registerCommand("mycelium.export", () => provider.exportGraph())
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

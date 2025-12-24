import * as vscode from 'vscode';
import { GraphStore } from '../graph/store';

export async function extractSymbols(store: GraphStore, document: vscode.TextDocument) {
  const symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
    'vscode.executeDocumentSymbolProvider',
    document.uri
  );

  if (!symbols) return;

  function walk(sym: vscode.DocumentSymbol, parent?: string) {
    const id = `${sym.kind}:${sym.name}:${sym.range.start.line}`;
    store.addNode({ id, label: sym.name, type: 'symbol' });

    if (parent) store.addEdge({ from: parent, to: id });

    sym.children.forEach(c => walk(c, id));
  }

  symbols.forEach(s => walk(s));
}

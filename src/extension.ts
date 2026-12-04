import * as vscode from 'vscode';
import { MyceliumGraphView } from './views/graphView';

export function activate(context: vscode.ExtensionContext) {
  const provider = new MyceliumGraphView(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('mycelium.graphView', provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('mycelium.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('mycelium.export', () => provider.exportGraph()),
    vscode.commands.registerCommand('mycelium.search', () => provider.focusSearch())
  );
}

export function deactivate() {}

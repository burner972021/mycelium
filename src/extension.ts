import * as vscode from 'vscode';
import { MyceliumGraphView } from './views/graphView';

export function activate(context: vscode.ExtensionContext) {
  const provider = new MyceliumGraphView(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('mycelium.graphView', provider)
  );
}

export function deactivate() {}

import * as vscode from 'vscode';
import { GraphStore } from './graph/store';

/**
 * Open the file behind a graph node, with the cursor on its first line. The ID
 * comes from the webview, so only locations the scan recorded can be opened.
 */
export async function openSource(store: GraphStore, id: unknown): Promise<void> {
  const location = typeof id === 'string' ? store.locations.get(id) : undefined;
  if (!location) {
    return;
  }
  try {
    const start = new vscode.Position(location.startLine, 0);
    await vscode.window.showTextDocument(location.uri, {
      selection: new vscode.Range(start, start),
    });
  } catch {
    vscode.window.showWarningMessage(
      'Mycelium: could not open that file. It may have moved; try Refresh.'
    );
  }
}

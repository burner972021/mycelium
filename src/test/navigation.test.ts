import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { GraphStore } from '../graph/store';
import { openSource } from '../navigation';

suite('Jump to source', () => {
  teardown(() => vscode.commands.executeCommand('workbench.action.closeAllEditors'));

  test('opens the file at the first line of the node', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mycelium-nav-'));
    const file = path.join(dir, 'a.txt');
    fs.writeFileSync(file, 'one\ntwo\nthree\n');
    const store = new GraphStore();
    store.locations.set('n', { uri: vscode.Uri.file(file), startLine: 2, endLine: 2 });

    await openSource(store, 'n');

    const editor = vscode.window.activeTextEditor;
    assert.strictEqual(editor?.document.uri.fsPath, file);
    assert.strictEqual(editor.selection.active.line, 2);
  });

  test('ignores IDs the scan did not record', async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    for (const id of ['unknown', '/etc/passwd', 42, undefined]) {
      await openSource(new GraphStore(), id);
    }
    assert.strictEqual(vscode.window.activeTextEditor, undefined);
  });
});

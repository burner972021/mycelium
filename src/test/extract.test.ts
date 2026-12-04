import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { GraphStore } from '../graph/store';
import { extractFileSymbols, extractFromFiles, fileOnlyGraph } from '../extractors/symbols';

// We register our own DocumentSymbolProvider for "*.sym" files so the extractor
// tests are deterministic and don't depend on a built-in language server being
// ready in the test host. Every matched file yields: alpha, beta -> gamma.
class StubSymbolProvider implements vscode.DocumentSymbolProvider {
  provideDocumentSymbols(): vscode.DocumentSymbol[] {
    const range = new vscode.Range(0, 0, 0, 1);
    const alpha = new vscode.DocumentSymbol('alpha', '', vscode.SymbolKind.Function, range, range);
    const beta = new vscode.DocumentSymbol('beta', '', vscode.SymbolKind.Class, range, range);
    const gamma = new vscode.DocumentSymbol('gamma', '', vscode.SymbolKind.Method, range, range);
    beta.children.push(gamma);
    return [alpha, beta];
  }
}

// For the reference pass: each ".ref" file has two functions, `caller` (lines
// 0–1) and `callee` (lines 2–3). The reference provider reports that `callee`
// is referenced from inside `caller`'s body, so we expect a caller -> callee
// edge.
class RefSymbolProvider implements vscode.DocumentSymbolProvider {
  provideDocumentSymbols(): vscode.DocumentSymbol[] {
    const caller = new vscode.DocumentSymbol(
      'caller', '', vscode.SymbolKind.Function,
      new vscode.Range(0, 0, 1, 0), new vscode.Range(0, 0, 0, 6)
    );
    const callee = new vscode.DocumentSymbol(
      'callee', '', vscode.SymbolKind.Function,
      new vscode.Range(2, 0, 3, 0), new vscode.Range(2, 0, 2, 6)
    );
    return [caller, callee];
  }
}

class RefReferenceProvider implements vscode.ReferenceProvider {
  provideReferences(document: vscode.TextDocument, position: vscode.Position): vscode.Location[] {
    // Only `callee` (declared on line 2) has an inbound reference, located
    // inside `caller`'s body on line 0.
    if (position.line === 2) {
      return [new vscode.Location(document.uri, new vscode.Position(0, 3))];
    }
    return [];
  }
}

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mycelium-test-'));
}

function writeSym(file: string): void {
  fs.writeFileSync(file, 'symbols\n');
}

function fileNodes(store: GraphStore) {
  return store.toJSON().nodes.filter((n) => n.data.type === 'File');
}

suite('Symbol extraction', function () {
  this.timeout(30000);

  let registration: vscode.Disposable;

  suiteSetup(() => {
    registration = vscode.languages.registerDocumentSymbolProvider(
      { scheme: 'file', pattern: '**/*.sym' },
      new StubSymbolProvider()
    );
  });

  suiteTeardown(() => {
    registration.dispose();
  });

  test('extractFileSymbols adds a File node with child symbols', async () => {
    const dir = tmpDir();
    const file = path.join(dir, 'a.sym');
    writeSym(file);

    const store = new GraphStore();
    const added = await extractFileSymbols(store, vscode.Uri.file(file));

    assert.ok(added, 'expected the file to contribute symbols');
    assert.strictEqual(fileNodes(store).length, 1);

    const json = store.toJSON();
    const labels = json.nodes.map((n) => n.data.label);
    assert.ok(labels.includes('alpha'), 'top-level symbol "alpha" should be a node');
    assert.ok(labels.includes('beta'), 'top-level symbol "beta" should be a node');
    assert.ok(labels.includes('gamma'), 'nested symbol "gamma" should be a node');

    // Symbol kinds should be carried through as readable type names.
    const types = new Set(json.nodes.map((n) => n.data.type));
    assert.ok(types.has('Function'));
    assert.ok(types.has('Class'));
    assert.ok(types.has('Method'));

    // Every non-File node should be reachable via a parent edge.
    const targets = new Set(json.edges.map((e) => e.data.target));
    for (const n of json.nodes) {
      if (n.data.type !== 'File') {
        assert.ok(targets.has(n.data.id), `node "${n.data.label}" should have a parent edge`);
      }
    }
  });

  test('records a source location for every node, without exposing it in toJSON', async () => {
    const dir = tmpDir();
    const file = path.join(dir, 'a.sym');
    writeSym(file);

    const store = new GraphStore();
    await extractFileSymbols(store, vscode.Uri.file(file));

    const json = store.toJSON();
    for (const n of json.nodes) {
      assert.strictEqual(store.locations.get(n.data.id)?.uri.fsPath, file);
      assert.deepStrictEqual(Object.keys(n.data).sort(), ['id', 'label', 'type']);
    }
  });

  test('symbol ids are namespaced per file (no cross-file collisions)', async () => {
    const dir = tmpDir();
    const a = path.join(dir, 'a.sym');
    const b = path.join(dir, 'b.sym');
    writeSym(a);
    writeSym(b);

    const store = new GraphStore();
    await extractFromFiles(store, [vscode.Uri.file(a), vscode.Uri.file(b)]);

    const json = store.toJSON();
    // 2 files + 3 symbols each = 8 distinct nodes (no collapsing despite identical names).
    assert.strictEqual(json.nodes.length, 8);
  });

  test('de-duplicates a symlink pointing at a sibling file', async () => {
    const dir = tmpDir();
    const real = path.join(dir, 'real.sym');
    const link = path.join(dir, 'link.sym');
    writeSym(real);
    fs.symlinkSync(real, link);

    const store = new GraphStore();
    const result = await extractFromFiles(store, [
      vscode.Uri.file(real),
      vscode.Uri.file(link),
    ]);

    assert.strictEqual(result.scanned, 1, 'symlink + target should collapse to one file');
    assert.strictEqual(fileNodes(store).length, 1);
  });

  test('de-duplicates a cross-directory symlink', async () => {
    const dir = tmpDir();
    const d1 = path.join(dir, 'pkg1');
    const d2 = path.join(dir, 'pkg2');
    fs.mkdirSync(d1);
    fs.mkdirSync(d2);
    const real = path.join(d1, 'shared.sym');
    const alias = path.join(d2, 'shared.sym');
    writeSym(real);
    fs.symlinkSync(real, alias);

    const store = new GraphStore();
    // Pass the alias first to prove ordering doesn't matter for de-duping.
    const result = await extractFromFiles(store, [
      vscode.Uri.file(alias),
      vscode.Uri.file(real),
    ]);

    assert.strictEqual(result.total, 1);
    assert.strictEqual(fileNodes(store).length, 1);
    assert.strictEqual(
      store.locations.values().next().value?.uri.fsPath,
      real,
      'the real file wins over the symlink'
    );
  });

  test('keeps genuinely distinct files separate', async () => {
    const dir = tmpDir();
    const a = path.join(dir, 'a.sym');
    const b = path.join(dir, 'b.sym');
    writeSym(a);
    writeSym(b);

    const store = new GraphStore();
    const result = await extractFromFiles(store, [vscode.Uri.file(a), vscode.Uri.file(b)]);

    assert.strictEqual(result.scanned, 2);
    assert.strictEqual(fileNodes(store).length, 2);
  });

  test('reports the files before querying their symbols', async () => {
    const dir = tmpDir();
    const file = path.join(dir, 'a.sym');
    writeSym(file);

    const store = new GraphStore();
    let seen: string[] = [];
    await extractFromFiles(store, [vscode.Uri.file(file)], 200, {
      onFiles: (uris) => {
        seen = uris.map((u) => u.fsPath);
        assert.strictEqual(store.nodes.size, 0);
      },
    });

    assert.deepStrictEqual(seen, [file]);
    assert.deepStrictEqual(
      fileOnlyGraph([vscode.Uri.file(file)]).toJSON().nodes,
      fileNodes(store),
      'the stand-in uses the same file nodes as the real graph'
    );
  });

  test('respects the maxFiles cap', async () => {
    const dir = tmpDir();
    const uris: vscode.Uri[] = [];
    for (let i = 0; i < 5; i++) {
      const f = path.join(dir, `f${i}.sym`);
      writeSym(f);
      uris.push(vscode.Uri.file(f));
    }

    const store = new GraphStore();
    const result = await extractFromFiles(store, uris, 3);

    assert.strictEqual(result.total, 5);
    assert.strictEqual(result.scanned, 3);
  });

  test('a broken symlink does not throw and contributes nothing', async () => {
    const dir = tmpDir();
    const missing = path.join(dir, 'missing.sym');
    const broken = path.join(dir, 'broken.sym');
    fs.symlinkSync(missing, broken); // target does not exist

    const store = new GraphStore();
    const result = await extractFromFiles(store, [vscode.Uri.file(broken)]);

    assert.strictEqual(store.toJSON().nodes.length, 0);
    assert.ok(result.total <= 1);
  });

  test('does not infer reference edges unless asked', async () => {
    const dir = tmpDir();
    const file = path.join(dir, 'a.sym');
    writeSym(file);

    const store = new GraphStore();
    await extractFromFiles(store, [vscode.Uri.file(file)]);

    const kinds = new Set(store.toJSON().edges.map((e) => e.data.kind));
    assert.ok(!kinds.has('ref'), 'reference inference should be off by default');
    assert.ok(kinds.has('contains'), 'containment edges should still be present');
  });
});

suite('Reference inference', function () {
  this.timeout(30000);

  let symReg: vscode.Disposable;
  let refReg: vscode.Disposable;

  suiteSetup(() => {
    const selector = { scheme: 'file', pattern: '**/*.ref' };
    symReg = vscode.languages.registerDocumentSymbolProvider(selector, new RefSymbolProvider());
    refReg = vscode.languages.registerReferenceProvider(selector, new RefReferenceProvider());
  });

  suiteTeardown(() => {
    symReg.dispose();
    refReg.dispose();
  });

  test('draws a caller -> callee edge from inferred references', async () => {
    const dir = tmpDir();
    const file = path.join(dir, 'a.ref');
    fs.writeFileSync(file, 'caller\n\ncallee\n');

    const store = new GraphStore();
    await extractFromFiles(store, [vscode.Uri.file(file)], 200, { inferReferences: true });

    const json = store.toJSON();
    const byId = new Map(json.nodes.map((n) => [n.data.id, n.data.label]));
    const refEdges = json.edges.filter((e) => e.data.kind === 'ref');

    assert.strictEqual(refEdges.length, 1, 'expected exactly one inferred reference edge');
    const edge = refEdges[0];
    assert.strictEqual(byId.get(edge.data.source), 'caller', 'edge should originate at caller');
    assert.strictEqual(byId.get(edge.data.target), 'callee', 'edge should point at callee');
  });

  test('skips a symbol referencing itself (no self-loop)', async () => {
    const dir = tmpDir();
    const file = path.join(dir, 'a.ref');
    fs.writeFileSync(file, 'caller\n\ncallee\n');

    const store = new GraphStore();
    await extractFromFiles(store, [vscode.Uri.file(file)], 200, { inferReferences: true });

    const selfLoops = store.toJSON().edges.filter((e) => e.data.source === e.data.target);
    assert.strictEqual(selfLoops.length, 0);
  });
});

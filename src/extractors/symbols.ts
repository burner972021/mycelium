import * as fs from 'fs';
import * as vscode from 'vscode';
import { GraphStore } from '../graph/store';

// Source files we attempt to scan for the workspace-wide view. Everything else
// (assets, lockfiles, binaries) is skipped so we don't open them needlessly.
const SOURCE_GLOB =
  '**/*.{ts,tsx,js,jsx,mjs,cjs,py,java,c,h,cpp,hpp,cc,cs,go,rb,rs,php,swift,kt,kts,scala,vue,svelte}';
const EXCLUDE_GLOB = '**/{node_modules,.git,dist,out,.vscode-test,bower_components}/**';
const DEFAULT_MAX_FILES = 200;
const SCAN_CONCURRENCY = 12;

/** Run an async fn over items with a bounded number of concurrent workers. */
async function runPool<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<unknown>
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      await fn(items[next++]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

async function getDocumentSymbols(
  uri: vscode.Uri
): Promise<vscode.DocumentSymbol[] | undefined> {
  try {
    return await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
      'vscode.executeDocumentSymbolProvider',
      uri
    );
  } catch {
    // Unreadable file / broken symlink / no provider: treat as no symbols.
    return undefined;
  }
}

function walk(
  store: GraphStore,
  fileId: string,
  sym: vscode.DocumentSymbol,
  parent: string
) {
  // Namespace the id by file so identically-named symbols in different files
  // don't collapse into one node.
  const id = `${fileId}#${sym.kind}:${sym.name}:${sym.range.start.line}`;
  // Use the human-readable SymbolKind name (e.g. "Function", "Class") so the
  // webview can colour-code nodes by type.
  const type = vscode.SymbolKind[sym.kind] ?? 'Symbol';
  store.addNode({ id, label: sym.name, type });
  store.addEdge({ from: parent, to: id });

  sym.children.forEach(c => walk(store, fileId, c, id));
}

/**
 * Add a single file to the store as a "File" node with its symbols hung
 * beneath it. Returns true if the file contributed any symbols.
 */
export async function extractFileSymbols(
  store: GraphStore,
  uri: vscode.Uri
): Promise<boolean> {
  const symbols = await getDocumentSymbols(uri);
  if (!symbols || symbols.length === 0) {
    return false;
  }

  const fileId = `file:${uri.fsPath}`;
  store.addNode({ id: fileId, label: vscode.workspace.asRelativePath(uri), type: 'File' });
  symbols.forEach(s => walk(store, fileId, s, fileId));
  return true;
}

/**
 * Process an explicit list of files, de-duplicating by real (symlink-resolved)
 * path so the same underlying file isn't rendered twice. Exposed for testing.
 */
export async function extractFromFiles(
  store: GraphStore,
  uris: vscode.Uri[],
  maxFiles = DEFAULT_MAX_FILES
): Promise<{ scanned: number; total: number }> {
  const seen = new Set<string>();
  const unique: vscode.Uri[] = [];
  for (const uri of uris) {
    let real = uri.fsPath;
    try {
      real = fs.realpathSync(uri.fsPath);
    } catch {
      // Broken symlink or unreadable path: fall back to the literal path.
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

/**
 * Scan every source file in the workspace and build a forest of
 * file -> symbol nodes.
 */
export async function extractWorkspaceSymbols(
  store: GraphStore,
  maxFiles = DEFAULT_MAX_FILES
): Promise<{ scanned: number; total: number }> {
  const uris = await vscode.workspace.findFiles(SOURCE_GLOB, EXCLUDE_GLOB);
  return extractFromFiles(store, uris, maxFiles);
}

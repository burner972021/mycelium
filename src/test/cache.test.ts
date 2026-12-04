import * as assert from 'assert';
import type * as vscode from 'vscode';
import { loadGraph, saveGraph } from '../graph/cache';

function memory(initial?: unknown): vscode.Memento {
  const values = new Map<string, unknown>();
  if (initial !== undefined) {
    values.set('mycelium.graph.v1', initial);
  }
  return {
    keys: () => [...values.keys()],
    get: (key: string) => values.get(key),
    update: async (key: string, value: unknown) => void values.set(key, value),
  } as vscode.Memento;
}

suite('Graph cache', () => {
  const data = {
    nodes: [{ data: { id: 'a', label: 'A', type: 'File' } }],
    edges: [],
  };

  test('returns what was saved', async () => {
    const state = memory();
    assert.strictEqual(loadGraph(state), undefined);
    await saveGraph(state, data);
    assert.deepStrictEqual(loadGraph(state), data);
  });

  test('ignores a malformed or empty entry', () => {
    for (const bad of ['text', {}, { nodes: 1, edges: [] }, { nodes: [], edges: [] }]) {
      assert.strictEqual(loadGraph(memory(bad)), undefined);
    }
  });
});

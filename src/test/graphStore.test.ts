import * as assert from 'assert';
import { GraphStore } from '../graph/store';

suite('GraphStore', () => {
  test('toJSON includes node type', () => {
    const store = new GraphStore();
    store.addNode({ id: 'a', label: 'A', type: 'Class' });

    const json = store.toJSON();
    assert.strictEqual(json.nodes.length, 1);
    assert.deepStrictEqual(json.nodes[0].data, { id: 'a', label: 'A', type: 'Class' });
  });

  test('toJSON builds edge id and source/target', () => {
    const store = new GraphStore();
    store.addNode({ id: 'a', label: 'A', type: 'File' });
    store.addNode({ id: 'b', label: 'B', type: 'Function' });
    store.addEdge({ from: 'a', to: 'b' });

    const json = store.toJSON();
    assert.strictEqual(json.edges.length, 1);
    assert.deepStrictEqual(json.edges[0].data, {
      id: 'a_b',
      source: 'a',
      target: 'b',
      kind: 'contains',
    });
  });

  test('addNode de-duplicates by id', () => {
    const store = new GraphStore();
    store.addNode({ id: 'a', label: 'A', type: 'File' });
    store.addNode({ id: 'a', label: 'A-again', type: 'File' });

    assert.strictEqual(store.toJSON().nodes.length, 1);
  });
});

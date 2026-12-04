import * as assert from 'assert';
import { SubgraphInput, collectSubgraph, isLarge } from '../ai/subgraph';
import { GraphEdge, GraphNode } from '../graph/model';

function input(
  ids: string[],
  edges: [string, string, ('contains' | 'ref')?][],
  overrides: Partial<SubgraphInput> = {},
  types: Record<string, string> = {}
): SubgraphInput {
  return {
    nodes: new Map<string, GraphNode>(
      ids.map((id) => [id, { id, label: id, type: types[id] ?? 'Function' }])
    ),
    edges: edges.map(([from, to, kind]): GraphEdge => ({ from, to, kind: kind ?? 'ref' })),
    spans: new Map(),
    focusId: ids[0],
    hiddenTypes: new Set(),
    showRefs: true,
    ...overrides,
  };
}

const ids = (graph: ReturnType<typeof collectSubgraph>) => graph!.nodes.map((n) => n.id);

suite('Subgraph collection', () => {
  test('takes immediate neighbours in either direction and no further', () => {
    const graph = collectSubgraph(input(['a', 'b', 'c', 'x'], [['a', 'b'], ['b', 'c'], ['x', 'a']]));
    assert.deepStrictEqual(ids(graph).sort(), ['a', 'b', 'x']);
    assert.strictEqual(graph!.nodes[0].id, 'a');
    assert.strictEqual(graph!.edges.length, 2);
  });

  test('leaves out hidden neighbours and does not reach past them', () => {
    const graph = collectSubgraph(
      input(['a', 'v', 'c'], [['a', 'v'], ['v', 'c']], { hiddenTypes: new Set(['Variable']) }, {
        v: 'Variable',
      })
    );
    assert.deepStrictEqual(ids(graph), ['a']);
    assert.strictEqual(graph!.edges.length, 0);
  });

  test('omits ref edges, counts and cycles when refs are hidden', () => {
    const graph = collectSubgraph(
      input(['a', 'b'], [['a', 'b'], ['b', 'a']], { showRefs: false })
    );
    assert.strictEqual(graph!.edges.length, 0);
    assert.strictEqual(graph!.cycles.length, 0);
    assert.ok(graph!.nodes.every((n) => n.refsIn === 0));
  });

  test('finds reference cycles but ignores containment', () => {
    const cyclic = collectSubgraph(input(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'a']]));
    assert.deepStrictEqual(cyclic!.cycles.map((c) => [...c].sort()), [['a', 'b', 'c']]);

    const nested = collectSubgraph(input(['a', 'b'], [['a', 'b', 'contains'], ['b', 'a']]));
    assert.strictEqual(nested!.cycles.length, 0);
  });

  test('counts inbound refs over the whole graph', () => {
    const graph = collectSubgraph(
      input(['a', 'hub', 'far', 'farther'], [['a', 'hub'], ['far', 'hub'], ['farther', 'far']])
    );
    assert.strictEqual(graph!.nodes.find((n) => n.id === 'hub')!.refsIn, 2);
  });

  test('flags very large functions from their line span', () => {
    const graph = collectSubgraph(
      input(['a'], [], { spans: new Map([['a', { startLine: 0, endLine: 99 }]]) })
    );
    assert.strictEqual(graph!.nodes[0].lines, 100);
    assert.ok(isLarge(graph!.nodes[0]));
  });

  test('an isolated node is a neighbourhood of one', () => {
    assert.deepStrictEqual(ids(collectSubgraph(input(['a', 'b'], []))), ['a']);
  });

  test('for a link, takes only its two ends', () => {
    const edges: [string, string][] = [['a', 'b'], ['b', 'a'], ['a', 'c']];
    const graph = collectSubgraph(input(['a', 'b', 'c'], edges, { edgeTo: 'b' }));
    assert.deepStrictEqual(ids(graph), ['a', 'b']);
    assert.strictEqual(graph!.edges.length, 2);
    assert.strictEqual(graph!.cycles.length, 1);
  });

  test('rejects a link that is not drawn', () => {
    const base: [string, string][] = [['a', 'b']];
    assert.strictEqual(collectSubgraph(input(['a', 'b', 'c'], base, { edgeTo: 'c' })), undefined);
    assert.strictEqual(
      collectSubgraph(input(['a', 'b'], base, { edgeTo: 'b', showRefs: false })),
      undefined
    );
  });

  test('returns undefined for a missing or hidden focus node', () => {
    assert.strictEqual(collectSubgraph(input(['a'], [], { focusId: 'gone' })), undefined);
    assert.strictEqual(
      collectSubgraph(input(['a'], [], { hiddenTypes: new Set(['Function']) })),
      undefined
    );
  });
});

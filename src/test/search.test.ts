import * as assert from 'assert';

interface Node {
  label: string;
  type: string;
}

// The webview's own script, loaded as-is.
const { searchNodes } = require('../../media/search') as {
  searchNodes(nodes: Node[], query: string, limit?: number): Node[];
};

const fn = (label: string): Node => ({ label, type: 'Function' });
const labels = (nodes: Node[]) => nodes.map((n) => n.label);

suite('Search', () => {
  test('ranks exact, then prefix, then substring, ignoring case', () => {
    const nodes = ['create_graph', 'GraphStore', 'graph', 'Graphs', 'other'].map(fn);
    assert.deepStrictEqual(labels(searchNodes(nodes, 'GRAPH')), [
      'graph', 'Graphs', 'GraphStore', 'create_graph',
    ]);
  });

  test('puts variables after everything else, even on an exact match', () => {
    const nodes = [{ label: 'graph', type: 'Variable' }, fn('create_graph')];
    assert.deepStrictEqual(labels(searchNodes(nodes, 'graph')), ['create_graph', 'graph']);
  });

  test('matches a file by its name without folders', () => {
    const nodes = [fn('utils_helper'), { label: 'src/lib/utils.py', type: 'File' }];
    assert.strictEqual(searchNodes(nodes, 'utils.py')[0].type, 'File');
  });

  test('returns nothing for a blank query and caps the results', () => {
    const nodes = Array.from({ length: 30 }, (_, i) => fn(`f${i}`));
    assert.deepStrictEqual(searchNodes(nodes, '  '), []);
    assert.strictEqual(searchNodes(nodes, 'f').length, 10);
  });
});

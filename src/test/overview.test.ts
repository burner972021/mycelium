import * as assert from 'assert';
import { buildOverview, readmeExcerpt } from '../ai/overview';
import { GraphEdge, GraphNode } from '../graph/model';

function graph(files: number) {
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  for (let i = 0; i < files; i++) {
    const file = `f${i}`;
    nodes.set(file, { id: file, label: `src/module${i}.py`, type: 'File' });
    for (const [name, type] of [[`Thing${i}`, 'Class'], [`value${i}`, 'Variable']]) {
      nodes.set(name, { id: name, label: name, type });
      edges.push({ from: file, to: name, kind: 'contains' });
    }
  }
  return { nodes, edges };
}

suite('Codebase overview', () => {
  test('lists files with their top-level symbols, not variables', () => {
    const { nodes, edges } = graph(2);
    const text = buildOverview(nodes, edges, '# Title\nDoes graphs.');
    assert.ok(text.startsWith('README: Does graphs.'));
    assert.ok(text.includes('src/module1.py: Thing1'));
    assert.ok(!text.includes('value1'));
  });

  test('works without a README', () => {
    const { nodes, edges } = graph(1);
    assert.strictEqual(buildOverview(nodes, edges), 'Files:\nsrc/module0.py: Thing0');
  });

  test('stays within the cap and says what was left out', () => {
    const { nodes, edges } = graph(500);
    const text = buildOverview(nodes, edges, 'x '.repeat(5_000));
    assert.ok(text.length <= 1_800);
    assert.ok(/and \d+ more files$/.test(text));
  });

  test('strips headings, badges, HTML and code from a README', () => {
    const excerpt = readmeExcerpt(
      '# T\n[![ci](a.svg)](b)\n<!-- hidden -->\n<p>Hello</p>\n```\nsecret()\n```\nworld'
    );
    assert.strictEqual(excerpt, 'Hello world');
  });
});

// Pure: a short sketch of the whole codebase, so the model knows where a symbol lives.
import { GraphEdge, GraphNode } from '../graph/model';

export const OVERVIEW_CHARS = 1_800;
const README_CHARS = 600;
const LISTED_TYPES = new Set([
  'Class', 'Function', 'Interface', 'Struct', 'Enum', 'Module', 'Namespace',
]);

/** The first prose of a README: no headings, badges, HTML or code blocks. */
export function readmeExcerpt(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?(```|$)/g, '')
    .replace(/<!--[\s\S]*?(-->|$)/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\[?!\[[^\]]*\]\([^)]*\)(\]\([^)]*\))?/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .join(' ')
    .slice(0, README_CHARS);
}

/**
 * The README opening followed by files and their top-level symbols, never longer
 * than `maxChars`. Source code is not included.
 */
export function buildOverview(
  nodes: Map<string, GraphNode>,
  edges: GraphEdge[],
  readme = '',
  maxChars = OVERVIEW_CHARS
): string {
  const symbols = new Map<string, string[]>();
  for (const node of nodes.values()) {
    if (node.type === 'File') {
      symbols.set(node.id, []);
    }
  }
  for (const edge of edges) {
    const child = nodes.get(edge.to);
    if (edge.kind !== 'ref' && child && LISTED_TYPES.has(child.type)) {
      symbols.get(edge.from)?.push(child.label);
    }
  }
  const files = [...symbols]
    .map(([id, names]) => {
      const list = names.sort().join(', ');
      return `${nodes.get(id)!.label}${list ? `: ${list}` : ''}`;
    })
    .sort();

  const excerpt = readmeExcerpt(readme);
  const lines = [...(excerpt ? [`README: ${excerpt}`] : []), 'Files:'];
  // Leave room for the "more files" line.
  const room = maxChars - 30;
  let length = lines.join('\n').length;
  let listed = 0;
  while (listed < files.length && length + files[listed].length + 1 <= room) {
    length += files[listed].length + 1;
    lines.push(files[listed++]);
  }
  if (listed < files.length) {
    lines.push(`… and ${files.length - listed} more files`);
  }
  return lines.join('\n').slice(0, maxChars);
}

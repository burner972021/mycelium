// Pure: no `vscode` import, so it can be tested with plain data.
import { GraphEdge, GraphNode, LineSpan } from '../graph/model';

/** A function or method at least this long is called out as very large. */
export const LARGE_LINES = 80;
/** A symbol with at least this many inbound references is called out. */
export const HEAVY_REFS = 5;

const MAX_HOPS = 1;
const CALLABLE_TYPES = new Set(['Function', 'Method', 'Constructor']);

export interface SubgraphInput {
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
  spans: Map<string, LineSpan>;
  focusId: string;
  /** Set to explain only the edge from `focusId` to this node. */
  edgeTo?: string;
  hiddenTypes: Set<string>;
  showRefs: boolean;
}

export interface SubgraphNode extends GraphNode {
  /** Hops from the focus node: 0 or 1. */
  distance: number;
  /** Inbound `ref` edges, counted over the whole graph. */
  refsIn: number;
  /** Length of the symbol in lines; undefined for files. */
  lines?: number;
}

export interface Subgraph {
  /** Ordered: focus first, then by distance, then most referenced. */
  nodes: SubgraphNode[];
  edges: GraphEdge[];
  /** Groups of node IDs that reference each other in a cycle. */
  cycles: string[][];
}

/**
 * The focus node and its immediate neighbours (the webview's focus view shows one
 * hop more). Neighbours are found over all edges, and hidden nodes and ref edges
 * are removed afterwards. Returns undefined if the focus node isn't visible.
 */
export function collectSubgraph(input: SubgraphInput): Subgraph | undefined {
  const { nodes, edges, spans, focusId, edgeTo, hiddenTypes, showRefs } = input;
  const focus = nodes.get(focusId);
  if (!focus || hiddenTypes.has(focus.type)) {
    return undefined;
  }

  const adjacent = new Map<string, string[]>();
  const refsIn = new Map<string, number>();
  const link = (a: string, b: string) => {
    const list = adjacent.get(a);
    if (list) {
      list.push(b);
    } else {
      adjacent.set(a, [b]);
    }
  };
  for (const e of edges) {
    link(e.from, e.to);
    link(e.to, e.from);
    if (showRefs && e.kind === 'ref') {
      refsIn.set(e.to, (refsIn.get(e.to) ?? 0) + 1);
    }
  }

  const distance = new Map<string, number>([[focusId, 0]]);
  let frontier = [focusId];
  for (let hop = 1; hop <= MAX_HOPS; hop++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const other of adjacent.get(id) ?? []) {
        if (!distance.has(other)) {
          distance.set(other, hop);
          next.push(other);
        }
      }
    }
    frontier = next;
  }

  if (edgeTo !== undefined) {
    const target = nodes.get(edgeTo);
    const drawn = edges.some(
      (e) => e.from === focusId && e.to === edgeTo && (showRefs || e.kind !== 'ref')
    );
    if (!target || hiddenTypes.has(target.type) || !drawn) {
      return undefined;
    }
  }

  const picked: SubgraphNode[] = [];
  for (const [id, hops] of distance) {
    if (edgeTo !== undefined && id !== focusId && id !== edgeTo) {
      continue;
    }
    const node = nodes.get(id);
    if (!node || hiddenTypes.has(node.type)) {
      continue;
    }
    const span = node.type === 'File' ? undefined : spans.get(id);
    picked.push({
      ...node,
      distance: hops,
      refsIn: refsIn.get(id) ?? 0,
      lines: span ? span.endLine - span.startLine + 1 : undefined,
    });
  }
  picked.sort((a, b) => a.distance - b.distance || b.refsIn - a.refsIn);

  const ids = new Set(picked.map((n) => n.id));
  const kept = edges.filter(
    (e) => ids.has(e.from) && ids.has(e.to) && (showRefs || e.kind !== 'ref')
  );

  return { nodes: picked, edges: kept, cycles: findCycles(kept.filter((e) => e.kind === 'ref')) };
}

export function isLarge(node: SubgraphNode): boolean {
  return CALLABLE_TYPES.has(node.type) && (node.lines ?? 0) >= LARGE_LINES;
}

/** Strongly connected components with more than one member (Tarjan). */
function findCycles(edges: GraphEdge[]): string[][] {
  const out = new Map<string, string[]>();
  for (const e of edges) {
    out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  }
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const cycles: string[][] = [];

  // Recursion depth is bounded by the neighbourhood size, not the workspace.
  const visit = (id: string) => {
    index.set(id, index.size);
    low.set(id, index.get(id)!);
    stack.push(id);
    onStack.add(id);
    for (const next of out.get(id) ?? []) {
      if (!index.has(next)) {
        visit(next);
        low.set(id, Math.min(low.get(id)!, low.get(next)!));
      } else if (onStack.has(next)) {
        low.set(id, Math.min(low.get(id)!, index.get(next)!));
      }
    }
    if (low.get(id) === index.get(id)) {
      const group = stack.splice(stack.indexOf(id));
      group.forEach((g) => onStack.delete(g));
      if (group.length > 1) {
        cycles.push(group);
      }
    }
  };
  for (const id of out.keys()) {
    if (!index.has(id)) {
      visit(id);
    }
  }
  return cycles;
}

export interface GraphNode {
  id: string;
  label: string;
  type: string;
}

/**
 * 'contains' = structural nesting (file → symbol, parent → child).
 * 'ref'      = an inferred call/reference (one symbol uses another).
 */
export type EdgeKind = 'contains' | 'ref';

export interface GraphEdge {
  from: string;
  to: string;
  kind?: EdgeKind;
}

/** Zero-based, inclusive line range of a node's source. */
export interface LineSpan {
  startLine: number;
  endLine: number;
}

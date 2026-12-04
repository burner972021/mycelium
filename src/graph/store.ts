import type * as vscode from 'vscode';
import { GraphNode, GraphEdge, LineSpan } from './model';

/** Where a node's source lives. Kept in the extension host only. */
export interface NodeLocation extends LineSpan {
  uri: vscode.Uri;
}

export class GraphStore {
  nodes = new Map<string, GraphNode>();
  edges: GraphEdge[] = [];
  // Deliberately separate from `nodes` so toJSON() can't leak it to the webview.
  locations = new Map<string, NodeLocation>();

  addNode(node: GraphNode) {
    this.nodes.set(node.id, node);
  }

  addEdge(edge: GraphEdge) {
    this.edges.push(edge);
  }

  toJSON() {
    return {
      nodes: Array.from(this.nodes.values()).map(n => ({
        data: { id: n.id, label: n.label, type: n.type }
      })),
      edges: this.edges.map(e => ({
        data: {
          id: `${e.from}_${e.to}`,  // unique edge ID
          source: e.from,
          target: e.to,
          kind: e.kind ?? 'contains'
        }
      }))
    };
  }
}

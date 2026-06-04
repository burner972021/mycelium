import { GraphNode, GraphEdge } from './model';

export class GraphStore {
  nodes = new Map<string, GraphNode>();
  edges: GraphEdge[] = [];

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

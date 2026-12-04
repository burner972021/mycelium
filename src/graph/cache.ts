import type * as vscode from 'vscode';
import { GraphStore } from './store';

// Bump the suffix if the shape of GraphData changes.
const KEY = 'mycelium.graph.v1';

export type GraphData = ReturnType<GraphStore['toJSON']>;

/** The graph saved for this workspace: names, paths and edges, no source code. */
export function loadGraph(state: vscode.Memento): GraphData | undefined {
  const data = state.get<Partial<GraphData>>(KEY);
  return Array.isArray(data?.nodes) && Array.isArray(data.edges) && data.nodes.length > 0
    ? (data as GraphData)
    : undefined;
}

export function saveGraph(state: vscode.Memento, data: GraphData): Thenable<void> {
  return state.update(KEY, data);
}

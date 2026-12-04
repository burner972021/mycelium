// Pure: decides when a rescan is worth redrawing, and when to scan again.

/** Delays between follow-up scans while language servers are still starting. */
const WARMUP_DELAYS_MS = [250, 500, 1000, 2000, 4000];
/** An unchanged graph only counts as settled after a wait this long. */
const SETTLED_AFTER_MS = 1000;

/**
 * How long to wait before scanning again, or undefined to stop. A cold language
 * server can return nothing, or only some symbols, so keep going while the graph
 * is empty or still changing.
 */
export function nextWarmupDelay(
  attempt: number,
  nodeCount: number,
  changed: boolean
): number | undefined {
  const waited = WARMUP_DELAYS_MS[attempt - 1] ?? 0;
  if (nodeCount > 0 && !changed && waited >= SETTLED_AFTER_MS) {
    return undefined;
  }
  return WARMUP_DELAYS_MS[attempt];
}

/**
 * A fingerprint of what the webview would draw. Scans run concurrently, so the
 * order of nodes and edges is ignored.
 */
export function graphSignature(
  data: { nodes: object[]; edges: object[] },
  ...extra: string[]
): string {
  const sorted = (items: object[]) => items.map((i) => JSON.stringify(i)).sort();
  return JSON.stringify([sorted(data.nodes), sorted(data.edges), ...extra]);
}

// Name search over graph nodes. No DOM or VS Code access, so tests can load it.
(function (root) {
  const MAX_RESULTS = 10;
  // Locals and literals repeat a lot and are rarely what someone is looking for.
  const MINOR_TYPES = ['Variable', 'Constant', 'String', 'Number', 'Boolean'];

  /**
   * Nodes whose name contains `query`, ignoring case: exact matches first, then
   * prefixes, then the rest, with minor types after all others. Files also match
   * on their name without folders.
   */
  function searchNodes(nodes, query, limit = MAX_RESULTS) {
    const wanted = query.trim().toLowerCase();
    if (!wanted) {
      return [];
    }
    const rank = (node) => {
      const full = String(node.label).toLowerCase();
      const names = node.type === 'File' ? [full, full.split('/').pop()] : [full];
      if (names.includes(wanted)) {
        return 0;
      }
      if (names.some((n) => n.startsWith(wanted))) {
        return 1;
      }
      return full.includes(wanted) ? 2 : -1;
    };
    const minor = (node) => Number(MINOR_TYPES.includes(node.type));
    return nodes
      .map((node) => ({ node, rank: rank(node) }))
      .filter((m) => m.rank >= 0)
      .sort(
        (a, b) =>
          minor(a.node) - minor(b.node) ||
          a.rank - b.rank ||
          a.node.label.length - b.node.label.length ||
          a.node.label.localeCompare(b.node.label)
      )
      .slice(0, limit)
      .map((m) => m.node);
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { searchNodes };
  } else {
    root.searchNodes = searchNodes;
  }
})(this);

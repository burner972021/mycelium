// @ts-check
/* global cytoscape */
(function () {
  const vscode = acquireVsCodeApi();

  // fcose ships as a registrable cytoscape extension. Register it if it didn't
  // auto-register; calling use() twice throws, which we ignore.
  try {
    if (window.cytoscapeFcose && cytoscape && typeof cytoscape.use === 'function') {
      cytoscape.use(window.cytoscapeFcose);
    }
  } catch (e) {
    /* already registered */
  }

  // Colour palette keyed by vscode.SymbolKind name. Drives the dynamic
  // colouring of nodes, their labels and the edges leading into them.
  const TYPE_COLOURS = {
    File: '#8c8c8c',
    Module: '#9c6ade',
    Namespace: '#9c6ade',
    Package: '#9c6ade',
    Class: '#e8a33d',
    Struct: '#e8a33d',
    Method: '#4a9eff',
    Constructor: '#4a9eff',
    Property: '#d9c64a',
    Field: '#d9c64a',
    Enum: '#d36ad3',
    EnumMember: '#d36ad3',
    Event: '#d36ad3',
    Interface: '#3db8a3',
    TypeParameter: '#3db8a3',
    Function: '#4ad991',
    Variable: '#d96a6a',
    Constant: '#d98c4a',
    String: '#9ccc65',
    Number: '#9ccc65',
    Boolean: '#9ccc65',
    Symbol: '#bdbdbd',
  };
  const DEFAULT_COLOUR = TYPE_COLOURS.Symbol;
  const colourFor = (type) => TYPE_COLOURS[type] || DEFAULT_COLOUR;

  /** Darken a #rrggbb colour by a factor (0..1) so edges read distinct from nodes. */
  function darken(hex, factor) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex);
    if (!m) {
      return hex;
    }
    const n = parseInt(m[1], 16);
    const parts = [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff].map((v) =>
      Math.round(v * factor).toString(16).padStart(2, '0')
    );
    return '#' + parts.join('');
  }

  const rootStyles = getComputedStyle(document.body);
  const themeBg =
    rootStyles.getPropertyValue('--vscode-editor-background').trim() || '#1e1e1e';

  const statusEl = document.getElementById('status');
  const setStatus = (text) => {
    if (statusEl) {
      statusEl.textContent = text;
    }
  };

  let cy;
  let fullGraph = { nodes: [], edges: [] };
  let lastNote = '';
  // 'LR' / 'TB' = dagre tree direction; 'fcose' = fast force-directed spread.
  let layoutMode = 'fcose';
  // Noisy leaf symbols (function-local vars/consts/literals) are hidden by
  // default so big graphs stay legible — re-enable any type from the legend.
  const NOISE_TYPES = ['Variable', 'Constant', 'String', 'Number', 'Boolean'];
  const disabledTypes = new Set(NOISE_TYPES);
  // Drill-down: when set, only this node + its 2-degree neighbourhood is shown.
  let focusId = null;
  let focusLabel = null;

  function buildStyle() {
    const labelPlacement =
      layoutMode === 'LR'
        ? { 'text-halign': 'right', 'text-valign': 'center', 'text-margin-x': 5, 'text-margin-y': 0 }
        : { 'text-halign': 'center', 'text-valign': 'bottom', 'text-margin-x': 0, 'text-margin-y': 4 };

    return [
      {
        selector: 'node',
        style: Object.assign(
          {
            label: 'data(label)',
            'background-color': (ele) => colourFor(ele.data('type')),
            color: (ele) => colourFor(ele.data('type')),
            'font-size': 10,
            width: 16,
            height: 16,
            'min-zoomed-font-size': 7,
            'text-outline-color': themeBg,
            'text-outline-width': 1,
          },
          labelPlacement
        ),
      },
      {
        selector: 'node[type = "File"]',
        style: {
          shape: 'round-rectangle',
          width: 20,
          height: 20,
          'font-weight': 'bold',
        },
      },
      {
        // the node the view is currently focused on
        selector: 'node.focused',
        style: {
          'border-width': 3,
          'border-color': rootStyles.getPropertyValue('--vscode-focusBorder').trim() || '#4a9eff',
        },
      },
      {
        selector: 'edge',
        style: {
          width: 1.4,
          'line-color': (ele) => darken(colourFor(ele.target().data('type')), 0.7),
          'target-arrow-color': (ele) =>
            darken(colourFor(ele.target().data('type')), 0.7),
          'target-arrow-shape': 'triangle',
          'arrow-scale': 0.8,
          'curve-style': 'bezier',
        },
      },
      // hidden by the type filter or by the drill-down focus
      { selector: '.filtered', style: { display: 'none' } },
      { selector: '.outoffocus', style: { display: 'none' } },
    ];
  }

  function layoutOptions() {
    if (layoutMode === 'fcose') {
      const visible = cy ? cy.nodes(':visible').length : 0;
      return {
        name: 'fcose',
        // 'draft' (spectral only) is near-instant on big graphs; 'default'
        // adds force-directed polish for nicer small/medium graphs.
        quality: visible > 1000 ? 'draft' : 'default',
        animate: false,
        randomize: true,
        fit: true,
        padding: 30,
        nodeSeparation: 75,
        idealEdgeLength: 55,
        nodeRepulsion: 4500,
        gravity: 0.25,
        packComponents: true,
      };
    }
    return {
      name: 'dagre',
      rankDir: layoutMode,
      nodeSep: 22,
      edgeSep: 10,
      rankSep: 60,
      animate: false,
      fit: true,
      padding: 24,
    };
  }

  function runLayout() {
    if (!cy) {
      return;
    }
    // Lay out only what's visible so hidden (filtered/out-of-focus) nodes
    // don't waste space, and the view fits to the meaningful subset.
    cy.elements(':visible').layout(layoutOptions()).run();
  }

  function applyFilter() {
    if (!cy) {
      return;
    }
    cy.batch(() => {
      cy.nodes().forEach((n) => n.toggleClass('filtered', disabledTypes.has(n.data('type'))));
      cy.edges().forEach((e) =>
        e.toggleClass('filtered', e.source().hasClass('filtered') || e.target().hasClass('filtered'))
      );
    });
  }

  function applyFocus() {
    if (!cy) {
      return;
    }
    cy.batch(() => {
      cy.nodes().removeClass('focused');
      if (!focusId) {
        cy.elements().removeClass('outoffocus');
        return;
      }
      const node = cy.getElementById(focusId);
      if (node.empty() || node.hasClass('filtered')) {
        focusId = null;
        focusLabel = null;
        cy.elements().removeClass('outoffocus');
        return;
      }
      // node + everything within 2 hops (parent, children, grandchildren,
      // siblings, and the edges among them)
      let keep = node.closedNeighborhood();
      keep = keep.union(keep.neighborhood());
      cy.elements().addClass('outoffocus');
      keep.removeClass('outoffocus');
      node.addClass('focused');
    });
  }

  /** Re-apply the type filter + focus, then lay out and refresh the status. */
  function rerender() {
    applyFilter();
    applyFocus();
    runLayout();
    refreshStatus();
  }

  function focusOn(node) {
    focusId = node.id();
    focusLabel = node.data('label');
    rerender();
  }

  function resetFocus() {
    if (!focusId) {
      return;
    }
    focusId = null;
    focusLabel = null;
    rerender();
  }

  function refreshStatus() {
    const total = (fullGraph.nodes || []).length;
    const visible = cy ? cy.nodes(':visible').length : total;
    const edges = cy ? cy.edges(':visible').length : (fullGraph.edges || []).length;
    const nodeText = visible === total ? `${total} nodes` : `${visible}/${total} nodes`;
    const parts = [`${nodeText} · ${edges} edges`];
    if (focusLabel) {
      parts.push(`focused: ${focusLabel} (tap background to reset)`);
    } else if (disabledTypes.size > 0) {
      parts.push(`${disabledTypes.size} type${disabledTypes.size > 1 ? 's' : ''} hidden — “All” to show`);
    }
    if (lastNote) {
      parts.push(lastNote);
    }
    setStatus(parts.join(' · '));
  }

  function buildLegend(types) {
    const legend = document.getElementById('legend');
    if (!legend) {
      return;
    }
    legend.innerHTML = '';

    const hint = document.createElement('span');
    hint.className = 'hint';
    hint.textContent = 'Show:';
    legend.appendChild(hint);

    for (const type of types) {
      const item = document.createElement('button');
      item.className = 'item' + (disabledTypes.has(type) ? ' off' : '');
      item.title = `Toggle ${type} nodes`;

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.backgroundColor = colourFor(type);
      const label = document.createElement('span');
      label.textContent = type;
      item.appendChild(swatch);
      item.appendChild(label);

      item.addEventListener('click', () => {
        if (disabledTypes.has(type)) {
          disabledTypes.delete(type);
        } else {
          disabledTypes.add(type);
        }
        item.classList.toggle('off');
        rerender();
      });

      legend.appendChild(item);
    }

    const allBtn = document.createElement('button');
    allBtn.className = 'ctl';
    allBtn.textContent = 'All';
    allBtn.title = 'Show all types';
    allBtn.addEventListener('click', () => {
      disabledTypes.clear();
      buildLegend(types);
      rerender();
    });
    legend.appendChild(allBtn);
  }

  function render(graph, note) {
    fullGraph = { nodes: graph.nodes || [], edges: graph.edges || [] };
    lastNote = note || '';
    focusId = null;
    focusLabel = null;

    cy = cytoscape({
      container: document.getElementById('cy'),
      elements: fullGraph.nodes.concat(fullGraph.edges),
      style: buildStyle(),
      wheelSensitivity: 0.2,
      minZoom: 0.05,
      maxZoom: 3,
    });

    // Drill-down: tap a node to focus on it + its 2-degree neighbourhood;
    // tap the empty background to zoom back out.
    cy.on('tap', 'node', (evt) => focusOn(evt.target));
    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        resetFocus();
      }
    });

    const types = Array.from(new Set(fullGraph.nodes.map((n) => n.data.type || 'Symbol'))).sort();
    buildLegend(types);
    rerender();
  }

  function exportPng() {
    if (!cy) {
      return;
    }
    const png = cy.png({ full: true, scale: 2, bg: themeBg });
    vscode.postMessage({ type: 'export', data: png });
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    switch (msg.type) {
      case 'update':
        render(msg.data, msg.note);
        break;
      case 'doExport':
        exportPng();
        break;
    }
  });

  document.getElementById('refresh').addEventListener('click', () => {
    setStatus('Scanning…');
    vscode.postMessage({ type: 'refresh' });
  });
  document.getElementById('fit').addEventListener('click', () => {
    if (cy) {
      cy.fit(cy.elements(':visible'), 24);
    }
  });
  document.getElementById('reset').addEventListener('click', resetFocus);
  document.getElementById('layoutSelect').addEventListener('change', (e) => {
    layoutMode = e.target.value;
    if (cy) {
      cy.style(buildStyle());
      runLayout();
    }
  });
  document.getElementById('export').addEventListener('click', exportPng);

  // Tell the extension we are ready to receive graph data.
  setStatus('Scanning…');
  vscode.postMessage({ type: 'ready' });
})();

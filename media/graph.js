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
  // 'LR' / 'TB' = dagre tree direction; 'fcose' = fast force-directed spread (default).
  let layoutMode = 'fcose';
  // Symbol types the user has switched OFF via the legend.
  const disabledTypes = new Set();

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
      { selector: '.filtered', style: { display: 'none' } },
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
        // pack the many disconnected file-trees together neatly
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
    // Lay out only what's visible so hidden (filtered) nodes don't waste space.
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

  function refreshStatus() {
    const total = (fullGraph.nodes || []).length;
    const visible = cy ? cy.nodes(':visible').length : total;
    const edges = cy ? cy.edges(':visible').length : (fullGraph.edges || []).length;
    const nodeText = visible === total ? `${total} nodes` : `${visible}/${total} nodes`;
    const parts = [`${nodeText} · ${edges} edges`];
    if (lastNote) {
      parts.push(lastNote);
    }
    if (total > 1200 && disabledTypes.size === 0) {
      parts.push('tip: click legend types to filter');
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
        applyFilter();
        runLayout();
        refreshStatus();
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
      applyFilter();
      runLayout();
      refreshStatus();
    });
    legend.appendChild(allBtn);
  }

  function render(graph, note) {
    fullGraph = { nodes: graph.nodes || [], edges: graph.edges || [] };
    lastNote = note || '';

    cy = cytoscape({
      container: document.getElementById('cy'),
      elements: fullGraph.nodes.concat(fullGraph.edges),
      style: buildStyle(),
      wheelSensitivity: 0.2,
      // Clamp zoom so huge graphs don't fit down to invisible specks.
      minZoom: 0.08,
      maxZoom: 3,
    });

    const types = Array.from(new Set(fullGraph.nodes.map((n) => n.data.type || 'Symbol'))).sort();
    buildLegend(types);
    applyFilter();
    runLayout();
    refreshStatus();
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

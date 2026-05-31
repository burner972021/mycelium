// @ts-check
/* global cytoscape */
(function () {
  const vscode = acquireVsCodeApi();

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

  function buildLegend(types) {
    const legend = document.getElementById('legend');
    if (!legend) {
      return;
    }
    legend.innerHTML = '';
    for (const type of types) {
      const item = document.createElement('span');
      item.className = 'item';
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.backgroundColor = colourFor(type);
      const label = document.createElement('span');
      label.textContent = type;
      item.appendChild(swatch);
      item.appendChild(label);
      legend.appendChild(item);
    }
  }

  function render(graph, note) {
    const elements = (graph.nodes || []).concat(graph.edges || []);

    cy = cytoscape({
      container: document.getElementById('cy'),
      elements,
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'background-color': (ele) => colourFor(ele.data('type')),
            color: (ele) => colourFor(ele.data('type')),
            'font-size': 9,
            'text-valign': 'bottom',
            'text-halign': 'center',
            'text-margin-y': 3,
            width: 14,
            height: 14,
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
      ],
      layout: { name: 'dagre', rankDir: 'TB', nodeSep: 20, rankSep: 40 },
      wheelSensitivity: 0.2,
    });

    const types = Array.from(
      new Set((graph.nodes || []).map((n) => n.data.type || 'Symbol'))
    ).sort();
    buildLegend(types);

    const counts = `${(graph.nodes || []).length} nodes · ${
      (graph.edges || []).length
    } edges`;
    setStatus(note ? `${counts} · ${note}` : counts);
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
      cy.fit(undefined, 20);
    }
  });
  document.getElementById('export').addEventListener('click', exportPng);

  // Tell the extension we are ready to receive graph data.
  setStatus('Scanning…');
  vscode.postMessage({ type: 'ready' });
})();

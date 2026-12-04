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

  const emptyEl = document.getElementById('empty');
  const tooltipEl = document.getElementById('tooltip');
  // id -> { label, type } for resolving tooltip details and edge endpoints.
  let nodeIndex = new Map();

  let cy;
  let fullGraph = { nodes: [], edges: [] };
  let lastNote = '';
  // 'LR' / 'TB' = dagre tree direction; 'fcose' = fast force-directed spread.
  let layoutMode = 'fcose';
  // Only the outline of a codebase is shown at first, so graphs stay legible;
  // every other type can be switched on from the legend.
  const DEFAULT_TYPES = new Set(['File', 'Class', 'Function']);
  const disabledTypes = new Set();
  // Types already given their default, so rescans keep the user's choices.
  const seenTypes = new Set();
  // Inferred call/reference edges can be toggled off to see just the structure.
  let showRefs = true;
  // Drill-down: when set, only this node + its 2-degree neighbourhood is shown.
  let focusId = null;
  let focusLabel = null;

  // --- Explanation panel ---------------------------------------------------
  const explainBtn = document.getElementById('explain');
  const sourceBtn = document.getElementById('source');
  const explainPanel = document.getElementById('explainPanel');
  const explainTitle = document.getElementById('explainTitle');
  const explainNotes = document.getElementById('explainNotes');
  const explainText = document.getElementById('explainText');
  const explainStop = document.getElementById('explainStop');
  // Replies carry the request's id, so late ones from a stopped run are ignored.
  let requestId = 0;
  let explaining = false;
  // True while the graph is only a stand-in of files, with no symbols to explain.
  let loading = false;
  // The edge chosen by clicking it, as { id, from, to, label }.
  let pickedEdge = null;
  // The node or edge the panel is about, or null when the panel is closed.
  let explainedId = null;

  function addNote(text) {
    explainNotes.textContent += (explainNotes.textContent ? '\n' : '') + text;
  }

  function setExplaining(value) {
    explaining = value;
    explainStop.classList.toggle('hidden', !value);
    updateButtons();
  }

  function updateButtons() {
    explainBtn.disabled = explaining || loading || !(focusId || pickedEdge);
    explainBtn.textContent = pickedEdge ? '✦ Explain link' : '✦ Explain';
    // The stand-in graph shown while loading has no recorded locations.
    sourceBtn.disabled = loading || !focusId;
  }

  function pickEdge(edge) {
    const name = (id) => (nodeIndex.get(id) || {}).label || id;
    const from = edge.data('source');
    const to = edge.data('target');
    if (`edge:${edge.id()}` !== explainedId) {
      stopExplain('Stopped: another link was selected.');
    }
    clearPickedEdge();
    pickedEdge = { id: edge.id(), from, to, label: `${name(from)} → ${name(to)}` };
    edge.addClass('picked');
    refreshStatus();
  }

  function clearPickedEdge() {
    if (pickedEdge && cy) {
      cy.getElementById(pickedEdge.id).removeClass('picked');
    }
    pickedEdge = null;
  }

  function stopExplain(reason) {
    if (!explaining) {
      return;
    }
    requestId++;
    vscode.postMessage({ type: 'explainCancel' });
    addNote(reason);
    setExplaining(false);
  }

  function showPanel(visible) {
    explainPanel.classList.toggle('hidden', !visible);
    if (cy) {
      cy.resize();
      fitView();
    }
  }

  function startExplain() {
    const edge = pickedEdge;
    if (!(focusId || edge) || loading) {
      return;
    }
    explainedId = edge ? `edge:${edge.id}` : focusId;
    explainTitle.textContent = `Explain: ${edge ? edge.label : focusLabel}`;
    explainNotes.textContent = '';
    explainText.textContent = 'Asking the model…';
    explainText.dataset.waiting = 'true';
    setExplaining(true);
    showPanel(true);
    vscode.postMessage({
      type: 'explain',
      requestId: ++requestId,
      focusId: edge ? edge.from : focusId,
      edgeTo: edge ? edge.to : undefined,
      hiddenTypes: Array.from(disabledTypes),
      showRefs,
    });
  }

  function clearWaiting() {
    if (explainText.dataset.waiting) {
      explainText.textContent = '';
      delete explainText.dataset.waiting;
    }
  }

  // Model output is untrusted: it is only ever added as text, never as HTML.
  function onExplainMessage(msg) {
    if (msg.requestId !== requestId) {
      return;
    }
    switch (msg.type) {
      case 'explainStart':
        addNote(`Model: ${msg.model}`);
        msg.notes.forEach(addNote);
        break;
      case 'explainChunk':
        clearWaiting();
        explainText.append(msg.text);
        break;
      case 'explainDone':
        setExplaining(false);
        break;
      case 'explainError':
        if (!explainText.dataset.waiting) {
          addNote('The text below is incomplete.');
        }
        clearWaiting();
        addNote(msg.message);
        setExplaining(false);
        break;
    }
  }

  // Up to this many visible nodes, fitted views enlarge nodes and labels so they
  // stay readable however far out the fit has to zoom.
  const READABLE_MAX_NODES = 200;
  const MAX_UI_SCALE = 2.5;
  // A handful of nodes shouldn't be blown up to fill the panel.
  const MAX_FIT_ZOOM = 1.4;
  let uiScale = 1;

  // --- Search ---------------------------------------------------------------
  const searchInput = document.getElementById('search');
  const resultsEl = document.getElementById('searchResults');
  let matches = [];
  let activeMatch = 0;

  /** "Function · utils.py:12" for a symbol, "File" for a file. */
  function describeNode(node) {
    if (node.type === 'File') {
      return node.type;
    }
    const file = nodeIndex.get(node.id.slice(0, node.id.indexOf('#')));
    const line = Number(node.id.slice(node.id.lastIndexOf(':') + 1));
    return file ? `${node.type} · ${file.label}:${line + 1}` : node.type;
  }

  function closeResults() {
    matches = [];
    resultsEl.classList.add('hidden');
    resultsEl.textContent = '';
  }

  function showResults() {
    closeResults();
    if (!searchInput.value.trim()) {
      return;
    }
    matches = window.searchNodes(
      fullGraph.nodes.map((n) => n.data),
      searchInput.value
    );
    activeMatch = 0;
    // Names come from repository files, so they are only ever added as text.
    matches.forEach((node, i) => {
      const item = document.createElement('li');
      item.setAttribute('role', 'option');
      const name = document.createElement('span');
      name.textContent = node.label;
      const where = document.createElement('span');
      where.className = 'where';
      where.textContent = describeNode(node);
      item.append(name, where);
      // mousedown, so the choice lands before the input loses focus.
      item.addEventListener('mousedown', (e) => {
        e.preventDefault();
        chooseMatch(i);
      });
      resultsEl.appendChild(item);
    });
    if (!matches.length) {
      const none = document.createElement('li');
      none.className = 'none';
      none.textContent = 'No matches';
      resultsEl.appendChild(none);
    }
    resultsEl.classList.remove('hidden');
    highlightMatch(0);
  }

  function highlightMatch(index) {
    if (!matches.length) {
      return;
    }
    activeMatch = (index + matches.length) % matches.length;
    Array.from(resultsEl.children).forEach((item, i) => {
      item.classList.toggle('active', i === activeMatch);
    });
    resultsEl.children[activeMatch].scrollIntoView({ block: 'nearest' });
  }

  /** Focus the chosen node, showing its type first if that is switched off. */
  function chooseMatch(index) {
    const node = matches[index];
    closeResults();
    if (!node || !cy) {
      return;
    }
    if (disabledTypes.delete(node.type)) {
      buildLegend(graphTypes());
      applyFilter();
    }
    searchInput.value = node.label;
    focusOn(cy.getElementById(node.id));
  }

  searchInput.addEventListener('input', showResults);
  searchInput.addEventListener('focus', showResults);
  searchInput.addEventListener('blur', closeResults);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      highlightMatch(activeMatch + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') {
      chooseMatch(activeMatch);
    } else if (e.key === 'Escape') {
      searchInput.value = '';
      closeResults();
    }
  });

  function graphTypes() {
    return Array.from(new Set(fullGraph.nodes.map((n) => n.data.type || 'Symbol'))).sort();
  }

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
            'font-size': 11 * uiScale,
            width: 16 * uiScale,
            height: 16 * uiScale,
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
          width: 20 * uiScale,
          height: 20 * uiScale,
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
        // containment edges (file → symbol, parent → child): solid, coloured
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
      {
        // inferred reference/call edges: dashed and muted so they read as an
        // overlay on top of the structural tree
        selector: 'edge[kind = "ref"]',
        style: {
          width: 1,
          'line-style': 'dashed',
          'line-dash-pattern': [4, 3],
          'line-color': '#9aa0a6',
          'target-arrow-color': '#9aa0a6',
          'target-arrow-shape': 'vee',
          opacity: 0.5,
          'curve-style': 'bezier',
        },
      },
      {
        // the edge selected for explanation
        selector: 'edge.picked',
        style: {
          width: 3,
          opacity: 1,
          'line-color': rootStyles.getPropertyValue('--vscode-focusBorder').trim() || '#4a9eff',
          'target-arrow-color':
            rootStyles.getPropertyValue('--vscode-focusBorder').trim() || '#4a9eff',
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
      const huge = visible > 1000;
      return {
        name: 'fcose',
        // 'draft' (spectral only) is near-instant on big graphs; 'default'
        // adds force-directed polish for nicer small/medium graphs.
        quality: huge ? 'draft' : 'default',
        animate: false,
        randomize: true,
        fit: true,
        padding: 30,
        // Compact enough that a fitted view isn't mostly empty space, while
        // reserving room for labels.
        nodeDimensionsIncludeLabels: !huge,
        nodeSeparation: 75,
        idealEdgeLength: 50,
        nodeRepulsion: 4500,
        // Weaker gravity keeps loose/disconnected nodes from balling up.
        gravity: 0.12,
        gravityRange: 4.0,
        // Only grid-pack disconnected components on huge graphs (where compact
        // tiling is worth it). On normal graphs, letting the force sim place
        // them spreads the loose nodes out instead of stacking them in a grid.
        packComponents: huge,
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
    const layout = cy.elements(':visible').layout(layoutOptions());
    // fcose tiles fully-disconnected nodes into a tight grid; scatter them
    // once the main layout has settled so they don't read as an odd stack.
    layout.one('layoutstop', () => {
      if (layoutMode === 'fcose') {
        orientToPanel();
        spreadIsolated();
      }
      fitView();
    });
    layout.run();
  }

  /**
   * A force layout has no preferred direction, so if it came out wide in a tall
   * panel (or the reverse), swap the axes to use the space.
   */
  function orientToPanel() {
    const visible = cy.elements(':visible');
    const bb = visible.boundingBox();
    if (bb.w > bb.h === cy.width() > cy.height()) {
      return;
    }
    cy.batch(() => {
      visible.nodes().forEach((n) => {
        const { x, y } = n.position();
        n.position({ x: y, y: x });
      });
    });
  }

  /** Fit what's visible, sizing nodes and labels to remain readable. */
  function fitView() {
    if (!cy) {
      return;
    }
    const visible = cy.elements(':visible');
    if (visible.empty()) {
      return;
    }
    const setScale = (scale) => {
      if (Math.abs(scale - uiScale) > 0.01) {
        uiScale = scale;
        cy.style(buildStyle());
      }
    };
    const fit = () => {
      cy.fit(visible, 16);
      if (cy.zoom() > MAX_FIT_ZOOM) {
        cy.zoom(MAX_FIT_ZOOM);
        cy.center(visible);
      }
    };
    setScale(1);
    fit();
    if (visible.nodes().length <= READABLE_MAX_NODES) {
      setScale(Math.min(MAX_UI_SCALE, Math.max(1, 1 / cy.zoom())));
      fit();
    }
  }

  /**
   * Gather visible nodes that have no visible edges into a compact, lightly
   * jittered cluster centred just below the connected graph, instead of
   * fcose's tight grid stuck off in empty space.
   */
  function spreadIsolated() {
    if (!cy) {
      return;
    }
    const isolated = cy.nodes(':visible').filter((n) => n.connectedEdges(':visible').empty());
    const connected = cy.nodes(':visible').difference(isolated);
    if (isolated.empty() || connected.empty()) {
      return; // nothing to scatter, or no anchor to scatter around
    }

    const bb = connected.boundingBox();
    const gap = 70;
    const cols = Math.max(1, Math.ceil(Math.sqrt(isolated.length)));
    const gridWidth = (cols - 1) * gap;
    const centerX = bb.x1 + bb.w / 2;
    const startX = centerX - gridWidth / 2; // centre the bundle under the graph
    const startY = bb.y2 + 55;

    cy.batch(() => {
      isolated.forEach((n, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const jitterX = (Math.random() - 0.5) * 16;
        const jitterY = (Math.random() - 0.5) * 16;
        n.position({ x: startX + col * gap + jitterX, y: startY + row * gap + jitterY });
      });
    });
  }

  function applyFilter() {
    if (!cy) {
      return;
    }
    cy.batch(() => {
      cy.nodes().forEach((n) => n.toggleClass('filtered', disabledTypes.has(n.data('type'))));
      cy.edges().forEach((e) => {
        const endpointHidden = e.source().hasClass('filtered') || e.target().hasClass('filtered');
        const refHidden = e.data('kind') === 'ref' && !showRefs;
        e.toggleClass('filtered', endpointHidden || refHidden);
      });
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
    clearPickedEdge();
    if (node.id() !== explainedId) {
      stopExplain('Stopped: focus moved to another node.');
    }
    focusId = node.id();
    focusLabel = node.data('label');
    rerender();
  }

  function resetFocus() {
    if (pickedEdge) {
      stopExplain('Stopped: the selection was cleared.');
      clearPickedEdge();
      refreshStatus();
    }
    if (!focusId) {
      return;
    }
    stopExplain('Stopped: focus was reset.');
    focusId = null;
    focusLabel = null;
    rerender();
  }

  function refreshStatus() {
    // A filter can hide the selected edge.
    if (pickedEdge && !cy.getElementById(pickedEdge.id).visible()) {
      clearPickedEdge();
    }
    updateButtons();
    const total = (fullGraph.nodes || []).length;
    const visible = cy ? cy.nodes(':visible').length : total;
    const edges = cy ? cy.edges(':visible').length : (fullGraph.edges || []).length;
    const refTotal = (fullGraph.edges || []).filter((e) => e.data.kind === 'ref').length;
    const nodeText = visible === total ? `${total} nodes` : `${visible}/${total} nodes`;
    const parts = [`${nodeText} · ${edges} edges`];
    if (refTotal > 0) {
      parts.push(showRefs ? `${refTotal} refs` : `${refTotal} refs hidden`);
    }
    if (pickedEdge) {
      parts.push(`link: ${pickedEdge.label}`);
    } else if (focusLabel) {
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

  const escapeHtml = (s) =>
    String(s).replace(/[&<>"]/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
    ));

  /** Build the tooltip markup for a hovered node. */
  function nodeTooltip(node) {
    const label = node.data('label');
    const type = node.data('type') || 'Symbol';
    const colour = colourFor(type);
    let meta = '';
    if (type !== 'File') {
      // ids look like `file:/abs/path#Kind:name:line` — pull file + line out.
      const id = node.id();
      const hash = id.indexOf('#');
      const fileId = hash >= 0 ? id.slice(0, hash) : '';
      const file = nodeIndex.get(fileId);
      const line = Number(id.slice(id.lastIndexOf(':') + 1));
      const where = [file ? file.label : null, Number.isFinite(line) ? `line ${line + 1}` : null]
        .filter(Boolean)
        .join(' · ');
      if (where) {
        meta = `<div class="t-meta">${escapeHtml(where)}</div>`;
      }
    }
    const deg = node.connectedEdges(':visible').length;
    const degText = `<div class="t-meta">${deg} connection${deg === 1 ? '' : 's'}</div>`;
    return (
      `<div class="t-title"><span class="t-swatch" style="background:${colour}"></span>${escapeHtml(label)}</div>` +
      `<div class="t-type">${escapeHtml(type)}</div>${meta}${degText}`
    );
  }

  /** Build the tooltip markup for a hovered edge. */
  function edgeTooltip(edge) {
    const src = nodeIndex.get(edge.data('source'));
    const tgt = nodeIndex.get(edge.data('target'));
    const kind = edge.data('kind') === 'ref' ? 'reference (call / usage)' : 'contains';
    const from = src ? src.label : edge.data('source');
    const to = tgt ? tgt.label : edge.data('target');
    return (
      `<div class="t-title">${escapeHtml(from)} → ${escapeHtml(to)}</div>` +
      `<div class="t-type">${escapeHtml(kind)}</div>`
    );
  }

  function showTooltip(html) {
    if (!tooltipEl) {
      return;
    }
    tooltipEl.innerHTML = html;
    tooltipEl.classList.remove('hidden');
  }

  function hideTooltip() {
    if (tooltipEl) {
      tooltipEl.classList.add('hidden');
    }
  }

  function moveTooltip(evt) {
    if (!tooltipEl || tooltipEl.classList.contains('hidden')) {
      return;
    }
    const oe = evt.originalEvent;
    if (!oe) {
      return;
    }
    // Keep the box on-screen near the cursor.
    const pad = 14;
    let x = oe.clientX + pad;
    let y = oe.clientY + pad;
    const w = tooltipEl.offsetWidth;
    const h = tooltipEl.offsetHeight;
    if (x + w > window.innerWidth) {
      x = oe.clientX - pad - w;
    }
    if (y + h > window.innerHeight) {
      y = oe.clientY - pad - h;
    }
    tooltipEl.style.left = x + 'px';
    tooltipEl.style.top = y + 'px';
  }

  function render(graph, note, emptyMessage) {
    fullGraph = { nodes: graph.nodes || [], edges: graph.edges || [] };
    lastNote = note || '';
    focusId = null;
    focusLabel = null;
    pickedEdge = null;
    if (explainedId) {
      stopExplain('Stopped: the graph was rescanned.');
      addNote('This text describes the graph before the latest rescan.');
      explainedId = null;
    }
    nodeIndex = new Map(
      fullGraph.nodes.map((n) => [n.data.id, { label: n.data.label, type: n.data.type }])
    );

    // Empty graph: show a friendly message instead of a blank canvas.
    if (emptyEl) {
      if (fullGraph.nodes.length === 0) {
        emptyEl.textContent = emptyMessage || 'No symbols to show.';
        emptyEl.classList.remove('hidden');
      } else {
        emptyEl.classList.add('hidden');
      }
    }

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
    cy.on('tap', 'edge', (evt) => pickEdge(evt.target));
    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        resetFocus();
      }
    });

    // Hover details for nodes and edges.
    cy.on('mouseover', 'node', (evt) => showTooltip(nodeTooltip(evt.target)));
    cy.on('mouseover', 'edge', (evt) => showTooltip(edgeTooltip(evt.target)));
    cy.on('mouseout', 'node, edge', hideTooltip);
    cy.on('mousemove', moveTooltip);
    cy.on('pan zoom', hideTooltip);

    const types = graphTypes();
    for (const type of types) {
      if (!seenTypes.has(type)) {
        seenTypes.add(type);
        if (!DEFAULT_TYPES.has(type)) {
          disabledTypes.add(type);
        }
      }
    }
    buildLegend(types);
    rerender();
    // Matches listed for the previous graph may no longer exist.
    closeResults();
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
      case 'explainStart':
      case 'explainChunk':
      case 'explainDone':
      case 'explainError':
        onExplainMessage(msg);
        break;
      case 'update':
        loading = !!msg.loading;
        render(msg.data, msg.note, msg.empty);
        break;
      case 'fresh':
        // The cached graph on screen turned out to be current.
        loading = false;
        lastNote = msg.note || '';
        refreshStatus();
        break;
      case 'focusSearch':
        window.focus();
        searchInput.focus();
        searchInput.select();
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
  document.getElementById('fit').addEventListener('click', fitView);
  document.getElementById('reset').addEventListener('click', resetFocus);
  const refsBtn = document.getElementById('toggleRefs');
  refsBtn.addEventListener('click', () => {
    showRefs = !showRefs;
    refsBtn.classList.toggle('off', !showRefs);
    // Toggling visibility doesn't move nodes, so skip the (costly) relayout.
    applyFilter();
    refreshStatus();
  });
  document.getElementById('layoutSelect').addEventListener('change', (e) => {
    layoutMode = e.target.value;
    if (cy) {
      cy.style(buildStyle());
      runLayout();
    }
  });
  document.getElementById('export').addEventListener('click', exportPng);
  // VS Code has no built-in "this webview view has focus" condition, so report it
  // for the Ctrl+F keybinding.
  const reportFocus = (focused) => vscode.postMessage({ type: 'focus', focused });
  window.addEventListener('focus', () => reportFocus(true));
  window.addEventListener('blur', () => reportFocus(false));
  // Cytoscape swallows mousedown, so without this a click on the graph itself
  // leaves keyboard focus in the editor.
  document.getElementById('cy').addEventListener('pointerdown', () => window.focus(), true);
  explainBtn.addEventListener('click', startExplain);
  sourceBtn.addEventListener('click', () => {
    if (focusId) {
      vscode.postMessage({ type: 'openSource', id: focusId });
    }
  });
  explainStop.addEventListener('click', () => stopExplain('Stopped.'));
  document.getElementById('explainClose').addEventListener('click', () => {
    stopExplain('Stopped.');
    explainedId = null;
    showPanel(false);
  });

  // Tell the extension we are ready to receive graph data.
  setStatus('Scanning…');
  vscode.postMessage({ type: 'ready' });
})();

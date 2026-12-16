(function () {
  'use strict';

  const {
    GRID_COLS,
    GRID_ROWS,
    RACK_BAYS,
    SCENARIOS,
    FLEET_UNITS,
    buildScenarioGrid,
  } = window.AeroScenarios;

  const {
    ALGORITHM_META,
    cellKey,
    manhattanDistance,
    isCellPassable,
    createWarehouseProblem,
    runSearch,
    compareAllAlgorithms,
  } = window.AeroAlgorithms;

  const CELL_SIZE = 40;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const state = {
    activeView: 'floor-map',
    activeScenario: SCENARIOS[0],
    grid: null,
    problem: null,
    start: { ...SCENARIOS[0].start },
    pickup: SCENARIOS[0].pickup ? { ...SCENARIOS[0].pickup } : null,
    goal: { ...SCENARIOS[0].goal },
    battery: SCENARIOS[0].battery,
    carryingItem: SCENARIOS[0].carryingItem,
    initialHasPickedUp: SCENARIOS[0].initialHasPickedUp ?? true,
    amrId: SCENARIOS[0].amrId,
    selectedAlgo: 'astar',
    activeTool: 'inspect', // inspect | cone | congestion | start | goal
    comparisonResults: {},
    optimalCost: Infinity,
    activeResult: null,
    exploredKeys: new Set(),
    frontierKeys: new Set(),
    amrState: {
      x: SCENARIOS[0].start.x,
      y: SCENARIOS[0].start.y,
      battery: SCENARIOS[0].battery,
      carryingItem: SCENARIOS[0].carryingItem,
      hasPickedUp: SCENARIOS[0].initialHasPickedUp ?? true,
    },
    amrHeading: 0,
    animTimerId: null,
    roverTimerId: null,
  };

  // DOM References
  const els = {
    navItems: document.querySelectorAll('.nav-item'),
    viewPanels: document.querySelectorAll('.view-panel'),
    presetList: document.getElementById('presetList'),
    warehouseSelect: document.getElementById('warehouseSelect'),
    algorithmSelect: document.getElementById('algorithmSelect'),
    runRouteBtn: document.getElementById('runRouteBtn'),
    compareAllBtn: document.getElementById('compareAllBtn'),
    replayAnimBtn: document.getElementById('replayAnimBtn'),
    toolBtns: document.querySelectorAll('.seg-btn'),
    svgContainer: document.getElementById('svgContainer'),
    hoverReadout: document.getElementById('hoverReadout'),
    activeScenarioBadge: document.getElementById('activeScenarioBadge'),
    sidebarPayload: document.getElementById('sidebarPayload'),
    pillFleetOnline: document.getElementById('pillFleetOnline'),
    pillAvgBattery: document.getElementById('pillAvgBattery'),
    pillCongestionCount: document.getElementById('pillCongestionCount'),
    // KPIs
    kpiPathCost: document.getElementById('kpiPathCost'),
    kpiPathCostSub: document.getElementById('kpiPathCostSub'),
    kpiNodesExpanded: document.getElementById('kpiNodesExpanded'),
    kpiNodesSub: document.getElementById('kpiNodesSub'),
    kpiMaxFrontier: document.getElementById('kpiMaxFrontier'),
    kpiExecTime: document.getElementById('kpiExecTime'),
    // State Inspector
    stateModeBadge: document.getElementById('stateModeBadge'),
    formalTupleDisplay: document.getElementById('formalTupleDisplay'),
    stateX: document.getElementById('stateX'),
    stateY: document.getElementById('stateY'),
    stateBattery: document.getElementById('stateBattery'),
    stateCarrying: document.getElementById('stateCarrying'),
    statePickedUp: document.getElementById('statePickedUp'),
    stateStepCost: document.getElementById('stateStepCost'),
    stateHeuristic: document.getElementById('stateHeuristic'),
    statePathSteps: document.getElementById('statePathSteps'),
    // Comparison Table
    compareTableBody: document.getElementById('compareTableBody'),
    optimalSummaryBadge: document.getElementById('optimalSummaryBadge'),
    // Secondary views
    benchmarkGrid: document.getElementById('benchmarkGrid'),
    benchmarkRunAllBtn: document.getElementById('benchmarkRunAllBtn'),
    fleetViewGrid: document.getElementById('fleetViewGrid'),
  };

  let svgRefs = {
    svg: null,
    overlayRects: new Map(),
    heatBadges: new Map(),
    coneGroups: new Map(),
    pathGlow: null,
    pathCore: null,
    pickupGroup: null,
    goalRing: null,
    amrGroup: null,
  };

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function rebuildProblem() {
    state.problem = createWarehouseProblem({
      grid: state.grid,
      start: state.start,
      goal: state.goal,
      pickup: state.pickup,
      initialBattery: state.battery,
      targetItem: state.carryingItem,
      initialHasPickedUp: state.initialHasPickedUp,
    });
    return state.problem;
  }

  function countPassableCells() {
    let passable = 0;
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        if (isCellPassable(state.grid[y][x])) passable++;
      }
    }
    return passable;
  }

  function updateFleetPills() {
    const total = FLEET_UNITS.length;
    const activeCount = FLEET_UNITS.filter((u) => u.battery > 0).length;
    const avgBatt = Math.round(
      FLEET_UNITS.reduce((sum, u) => sum + u.battery, 0) / Math.max(1, total)
    );
    els.pillFleetOnline.textContent = `${activeCount}/${total} AMRs Active`;
    els.pillAvgBattery.textContent = `${avgBatt}%`;
  }

  function stopAnimations() {
    if (state.animTimerId !== null) {
      cancelAnimationFrame(state.animTimerId);
      state.animTimerId = null;
    }
    if (state.roverTimerId !== null) {
      clearInterval(state.roverTimerId);
      state.roverTimerId = null;
    }
  }

  function switchView(viewId) {
    state.activeView = viewId;
    els.navItems.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewId);
    });
    els.viewPanels.forEach((panel) => {
      panel.classList.toggle('active', panel.id === `view-${viewId}`);
    });
    if (viewId === 'benchmark') renderBenchmarkView();
    if (viewId === 'fleet') renderFleetView();
  }

  function renderPresetSidebar() {
    els.presetList.innerHTML = '';
    SCENARIOS.forEach((sc) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-btn ${sc.id === state.activeScenario.id ? 'active' : ''}`;
      btn.dataset.scenarioId = sc.id;
      btn.innerHTML = `
        <div class="preset-top">
          <span class="preset-name">${sc.name}</span>
          <span class="preset-tag">${sc.tag}</span>
        </div>
        <div class="preset-desc">${sc.description}</div>
      `;
      btn.addEventListener('click', () => loadScenario(sc.id, true));
      els.presetList.appendChild(btn);
    });
  }

  function updateCongestionPill() {
    let count = 0;
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        if (state.grid[y][x].cost > 1 && state.grid[y][x].cost < Infinity) {
          count++;
        }
      }
    }
    els.pillCongestionCount.textContent = `${count} cells`;
  }

  function loadScenario(scenarioId, runAfter = true) {
    stopAnimations();
    const sc = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];
    state.activeScenario = sc;
    state.grid = buildScenarioGrid(sc);
    state.start = { ...sc.start };
    state.pickup = sc.pickup ? { ...sc.pickup } : null;
    state.goal = { ...sc.goal };
    state.battery = sc.battery;
    state.carryingItem = sc.carryingItem;
    state.initialHasPickedUp = sc.initialHasPickedUp ?? true;
    state.amrId = sc.amrId;

    rebuildProblem();
    state.amrState = { ...state.problem.initialState };
    state.amrHeading = 0;

    els.activeScenarioBadge.textContent = sc.name;
    els.sidebarPayload.textContent = sc.carryingItem;
    const unitEl = document.querySelector('.unit-id');
    if (unitEl) unitEl.textContent = `ACTIVE UNIT: ${sc.amrId}`;

    renderPresetSidebar();
    updateFleetPills();
    updateCongestionPill();
    buildFloorSvg();

    if (runAfter) {
      runCompareAll(false);
      runSingleAnimated(state.selectedAlgo);
    }
  }

  function buildFloorSvg() {
    const width = GRID_COLS * CELL_SIZE;
    const height = GRID_ROWS * CELL_SIZE;
    els.svgContainer.innerHTML = '';

    const svg = createSvgEl('svg', {
      class: 'floor-svg',
      viewBox: `0 0 ${width} ${height}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': 'Interactive Warehouse 2D Floor Plan',
    });

    const defs = createSvgEl('defs');
    defs.innerHTML = `
      <filter id="cyanGlow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="3.5" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <pattern id="coneHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(244,63,94,0.28)" stroke-width="3" />
      </pattern>
    `;
    svg.appendChild(defs);

    const cellsGroup = createSvgEl('g', { id: 'cellsLayer' });
    const heatLayer = createSvgEl('g', { id: 'heatLayer' });
    const rackLabelLayer = createSvgEl('g', { id: 'rackLabelsLayer', 'pointer-events': 'none' });
    const pathLayer = createSvgEl('g', { id: 'pathLayer', 'pointer-events': 'none' });
    const amrLayer = createSvgEl('g', { id: 'amrLayer', 'pointer-events': 'none' });

    svgRefs.overlayRects.clear();
    svgRefs.heatBadges.clear();
    svgRefs.coneGroups.clear();

    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        const cell = state.grid[y][x];
        const px = x * CELL_SIZE;
        const py = y * CELL_SIZE;
        const k = cellKey(x, y);

        const g = createSvgEl('g', { class: 'grid-cell', 'data-x': x, 'data-y': y });

        let fill = '#0b111b';
        let stroke = 'rgba(148, 163, 184, 0.08)';
        if (cell.type === 'rack') {
          fill = '#182232';
          stroke = 'rgba(100, 116, 139, 0.25)';
        } else if (cell.type === 'charge') {
          fill = 'rgba(16, 185, 129, 0.14)';
          stroke = 'rgba(16, 185, 129, 0.45)';
        } else if (cell.type === 'pack') {
          fill = 'rgba(56, 189, 248, 0.14)';
          stroke = 'rgba(56, 189, 248, 0.45)';
        }

        const baseRect = createSvgEl('rect', {
          x: px + 0.5,
          y: py + 0.5,
          width: CELL_SIZE - 1,
          height: CELL_SIZE - 1,
          rx: cell.type === 'rack' ? 3 : 2,
          fill,
          stroke,
          'stroke-width': 1,
        });
        g.appendChild(baseRect);

        if (cell.type === 'rack') {
          g.appendChild(
            createSvgEl('line', {
              x1: px + 6,
              y1: py + 13,
              x2: px + CELL_SIZE - 6,
              y2: py + 13,
              stroke: 'rgba(148,163,184,0.2)',
              'stroke-width': 1.5,
            })
          );
          g.appendChild(
            createSvgEl('line', {
              x1: px + 6,
              y1: py + 26,
              x2: px + CELL_SIZE - 6,
              y2: py + 26,
              stroke: 'rgba(148,163,184,0.2)',
              'stroke-width': 1.5,
            })
          );
        }

        if (cell.type === 'charge') {
          g.appendChild(
            createSvgEl('path', {
              d: `M${px + 22} ${py + 7} L${px + 14} ${py + 20} H${px + 20} L${px + 18} ${py + 31} L${px + 27} ${py + 17} H${px + 21} Z`,
              fill: '#10b981',
              opacity: '0.9',
            })
          );
          const lbl = createSvgEl('text', {
            x: px + 20,
            y: py + 37,
            'text-anchor': 'middle',
            fill: '#6ee7b7',
            'font-size': '7',
            'font-family': 'JetBrains Mono, monospace',
            'font-weight': '600',
          });
          lbl.textContent = cell.label;
          g.appendChild(lbl);
        }

        if (cell.type === 'pack') {
          g.appendChild(
            createSvgEl('rect', {
              x: px + 11,
              y: py + 8,
              width: 18,
              height: 15,
              rx: 2,
              fill: 'rgba(56, 189, 248, 0.25)',
              stroke: '#38bdf8',
              'stroke-width': 1.3,
            })
          );
          g.appendChild(
            createSvgEl('path', {
              d: `M${px + 11} ${py + 13} H${px + 29} M${px + 20} ${py + 8} V${py + 13}`,
              stroke: '#7dd3fc',
              'stroke-width': 1.2,
            })
          );
          const lbl = createSvgEl('text', {
            x: px + 20,
            y: py + 35,
            'text-anchor': 'middle',
            fill: '#7dd3fc',
            'font-size': '6.8',
            'font-family': 'JetBrains Mono, monospace',
            'font-weight': '600',
          });
          lbl.textContent = cell.label;
          g.appendChild(lbl);
        }

        const overlay = createSvgEl('rect', {
          x: px + 2,
          y: py + 2,
          width: CELL_SIZE - 4,
          height: CELL_SIZE - 4,
          rx: 3,
          fill: 'transparent',
          stroke: 'transparent',
          'stroke-width': 1.2,
          'pointer-events': 'none',
        });
        g.appendChild(overlay);
        svgRefs.overlayRects.set(k, overlay);

        const badge = createSvgEl('text', {
          x: px + CELL_SIZE - 5,
          y: py + 11,
          'text-anchor': 'end',
          fill: '#fbbf24',
          'font-size': '8.5',
          'font-family': 'JetBrains Mono, monospace',
          'font-weight': '700',
          opacity: '0',
          'pointer-events': 'none',
        });
        heatLayer.appendChild(badge);
        svgRefs.heatBadges.set(k, badge);

        const coneG = createSvgEl('g', {
          opacity: cell.type === 'cone' ? '1' : '0',
          'pointer-events': 'none',
        });
        coneG.appendChild(
          createSvgEl('rect', {
            x: px + 2,
            y: py + 2,
            width: CELL_SIZE - 4,
            height: CELL_SIZE - 4,
            rx: 3,
            fill: 'url(#coneHatch)',
            stroke: 'rgba(244, 63, 94, 0.7)',
            'stroke-width': 1.2,
          })
        );
        coneG.appendChild(
          createSvgEl('path', {
            d: `M${px + 13} ${py + 30} L${px + 17.5} ${py + 10} H${px + 22.5} L${px + 27} ${py + 30} Z`,
            fill: '#f43f5e',
          })
        );
        coneG.appendChild(
          createSvgEl('path', {
            d: `M${px + 15.5} ${py + 21} H${px + 24.5} L${px + 23.6} ${py + 17} H${px + 16.4} Z`,
            fill: '#fde047',
          })
        );
        coneG.appendChild(
          createSvgEl('rect', {
            x: px + 10,
            y: py + 29,
            width: 20,
            height: 3.5,
            rx: 1.5,
            fill: '#fb7185',
          })
        );
        g.appendChild(coneG);
        svgRefs.coneGroups.set(k, coneG);

        g.appendChild(
          createSvgEl('rect', {
            class: 'cell-hover-ring',
            x: px + 1,
            y: py + 1,
            width: CELL_SIZE - 2,
            height: CELL_SIZE - 2,
            rx: 3,
            fill: 'transparent',
            stroke: 'transparent',
          })
        );

        g.addEventListener('mouseenter', () => onCellHover(x, y));
        g.addEventListener('mouseleave', () => onCellLeave());
        g.addEventListener('click', () => onCellClick(x, y));

        cellsGroup.appendChild(g);
      }
    }

    for (const bay of RACK_BAYS) {
      const cx = ((bay.cols[0] + bay.cols[1] + 1) / 2) * CELL_SIZE;
      const cy = ((bay.rows[0] + bay.rows[bay.rows.length - 1] + 1) / 2) * CELL_SIZE;
      rackLabelLayer.appendChild(
        createSvgEl('rect', {
          x: cx - 15,
          y: cy - 9,
          width: 30,
          height: 18,
          rx: 4,
          fill: '#0b111b',
          stroke: 'rgba(148,163,184,0.35)',
          'stroke-width': 1,
        })
      );
      const txt = createSvgEl('text', {
        x: cx,
        y: cy + 3.5,
        'text-anchor': 'middle',
        fill: '#94a3b8',
        'font-size': '10',
        'font-family': 'JetBrains Mono, monospace',
        'font-weight': '700',
      });
      txt.textContent = bay.label;
      rackLabelLayer.appendChild(txt);
    }

    // Optional Pickup marker for 2-leg missions (e.g. Cold-Chain Express)
    const pickupGroup = createSvgEl('g', { opacity: state.pickup ? '1' : '0' });
    if (state.pickup) {
      const px = (state.pickup.x + 0.5) * CELL_SIZE;
      const py = (state.pickup.y + 0.5) * CELL_SIZE;
      pickupGroup.appendChild(
        createSvgEl('circle', {
          cx: px,
          cy: py,
          r: 14,
          fill: 'rgba(245, 158, 11, 0.16)',
          stroke: '#fbbf24',
          'stroke-width': 1.8,
          'stroke-dasharray': '3 2',
        })
      );
      const pText = createSvgEl('text', {
        x: px,
        y: py + 3.5,
        'text-anchor': 'middle',
        fill: '#fde68a',
        'font-size': '9.5',
        'font-family': 'JetBrains Mono, monospace',
        'font-weight': '700',
      });
      pText.textContent = 'PKP';
      pickupGroup.appendChild(pText);
    }
    pathLayer.appendChild(pickupGroup);
    svgRefs.pickupGroup = pickupGroup;

    const goalRing = createSvgEl('circle', {
      cx: (state.goal.x + 0.5) * CELL_SIZE,
      cy: (state.goal.y + 0.5) * CELL_SIZE,
      r: 15,
      fill: 'none',
      stroke: '#38bdf8',
      'stroke-width': 2,
      'stroke-dasharray': '4 3',
    });
    pathLayer.appendChild(goalRing);
    svgRefs.goalRing = goalRing;

    const pathGlow = createSvgEl('polyline', { class: 'path-glow-line', points: '' });
    const pathCore = createSvgEl('polyline', { class: 'path-core-line', points: '' });
    pathLayer.appendChild(pathGlow);
    pathLayer.appendChild(pathCore);
    svgRefs.pathGlow = pathGlow;
    svgRefs.pathCore = pathCore;

    const amrGroup = createSvgEl('g', {
      class: 'amr-group',
      transform: `translate(${(state.amrState.x + 0.5) * CELL_SIZE}, ${(state.amrState.y + 0.5) * CELL_SIZE})`,
    });
    amrGroup.innerHTML = `
      <circle cx="0" cy="0" r="17" fill="rgba(0, 229, 255, 0.16)" stroke="rgba(0, 229, 255, 0.55)" stroke-width="1.2" />
      <rect x="-12" y="-10" width="24" height="20" rx="5" fill="#0f172a" stroke="#00e5ff" stroke-width="1.8" />
      <rect x="-14" y="-7" width="3" height="5" rx="1" fill="#64748b" />
      <rect x="-14" y="2" width="3" height="5" rx="1" fill="#64748b" />
      <rect x="11" y="-7" width="3" height="5" rx="1" fill="#64748b" />
      <rect x="11" y="2" width="3" height="5" rx="1" fill="#64748b" />
      <circle cx="0" cy="0" r="5" fill="#00e5ff" />
      <circle cx="0" cy="0" r="2.2" fill="#041019" />
      <polygon points="0,-14 -3.5,-9 3.5,-9" fill="#00e5ff" />
    `;
    amrLayer.appendChild(amrGroup);
    svgRefs.amrGroup = amrGroup;

    svg.appendChild(cellsGroup);
    svg.appendChild(heatLayer);
    svg.appendChild(rackLabelLayer);
    svg.appendChild(pathLayer);
    svg.appendChild(amrLayer);

    els.svgContainer.appendChild(svg);
    svgRefs.svg = svg;

    refreshCellOverlays();
  }

  function refreshCellOverlays() {
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        const cell = state.grid[y][x];
        const k = cellKey(x, y);
        const overlay = svgRefs.overlayRects.get(k);
        const badge = svgRefs.heatBadges.get(k);
        const coneG = svgRefs.coneGroups.get(k);
        if (!overlay) continue;

        if (coneG) {
          coneG.setAttribute('opacity', cell.type === 'cone' ? '1' : '0');
        }

        const isFrontier = state.frontierKeys.has(k);
        const isExplored = state.exploredKeys.has(k);

        let fill = 'transparent';
        let stroke = 'transparent';

        if (cell.type !== 'rack' && cell.type !== 'cone') {
          if (cell.cost >= 5) {
            fill = 'rgba(245, 158, 11, 0.30)';
            stroke = 'rgba(245, 158, 11, 0.55)';
          } else if (cell.cost >= 3) {
            fill = 'rgba(245, 158, 11, 0.16)';
            stroke = 'rgba(245, 158, 11, 0.36)';
          }
        }

        if (isExplored) {
          fill = cell.cost > 1 ? 'rgba(56, 189, 248, 0.24)' : 'rgba(56, 189, 248, 0.18)';
          stroke = 'rgba(56, 189, 248, 0.45)';
        }
        if (isFrontier) {
          fill = 'rgba(168, 85, 247, 0.36)';
          stroke = 'rgba(192, 132, 252, 0.85)';
        }

        overlay.setAttribute('fill', fill);
        overlay.setAttribute('stroke', stroke);

        if (badge) {
          if (cell.type !== 'rack' && cell.type !== 'cone' && cell.cost > 1) {
            badge.textContent = `×${cell.cost}`;
            badge.setAttribute('opacity', '0.95');
          } else {
            badge.setAttribute('opacity', '0');
          }
        }
      }
    }

    if (svgRefs.goalRing) {
      svgRefs.goalRing.setAttribute('cx', (state.goal.x + 0.5) * CELL_SIZE);
      svgRefs.goalRing.setAttribute('cy', (state.goal.y + 0.5) * CELL_SIZE);
    }
  }

  function renderPathPolyline(path) {
    if (!svgRefs.pathGlow || !svgRefs.pathCore) return;
    if (!path || path.length < 2) {
      svgRefs.pathGlow.setAttribute('points', '');
      svgRefs.pathCore.setAttribute('points', '');
      return;
    }
    const pts = path
      .map((p) => `${(p.x + 0.5) * CELL_SIZE},${(p.y + 0.5) * CELL_SIZE}`)
      .join(' ');
    svgRefs.pathGlow.setAttribute('points', pts);
    svgRefs.pathCore.setAttribute('points', pts);
  }

  function updateAmrVisual(pos, headingDeg) {
    if (!svgRefs.amrGroup) return;
    const cx = (pos.x + 0.5) * CELL_SIZE;
    const cy = (pos.y + 0.5) * CELL_SIZE;
    svgRefs.amrGroup.setAttribute('transform', `translate(${cx}, ${cy}) rotate(${headingDeg})`);
  }

  function updateStateInspector(amrState, modeLabel) {
    const cell = state.grid[amrState.y]?.[amrState.x];
    const stepCost = cell ? (cell.cost === Infinity ? '∞' : cell.cost) : 1;
    const hVal = state.problem ? state.problem.heuristic(amrState) : manhattanDistance(amrState, state.goal);
    const battRounded = Math.max(0, Math.round(amrState.battery));
    const itemDisplay = amrState.carryingItem ? `"${amrState.carryingItem}"` : 'null';

    els.stateModeBadge.textContent = modeLabel;
    els.formalTupleDisplay.textContent =
      `s = (x: ${amrState.x}, y: ${amrState.y}, battery: ${battRounded}%, carryingItem: ${itemDisplay}, hasPickedUp: ${amrState.hasPickedUp})`;

    els.stateX.textContent = amrState.x;
    els.stateY.textContent = amrState.y;
    els.stateBattery.textContent = `${battRounded}%`;
    els.stateBattery.className = `field-val mono ${
      battRounded >= 50 ? 'battery-ok' : battRounded >= 25 ? 'battery-warn' : 'battery-low'
    }`;
    els.stateCarrying.textContent = itemDisplay;
    els.statePickedUp.textContent = String(amrState.hasPickedUp);
    els.stateStepCost.textContent = stepCost;
    els.stateHeuristic.textContent = hVal;
    els.statePathSteps.textContent = state.activeResult ? state.activeResult.steps : 0;
  }

  function updateKpiCards(result) {
    if (!result) return;
    if (!result.found) {
      els.kpiPathCost.textContent = 'UNREACHABLE';
      els.kpiPathCostSub.textContent = 'No valid path under constraints';
    } else {
      els.kpiPathCost.textContent = result.pathCost;
      const optDelta =
        Number.isFinite(state.optimalCost) && result.pathCost > state.optimalCost
          ? `+${result.pathCost - state.optimalCost} vs optimal (${result.steps} steps)`
          : `Optimal cost (${result.steps} steps)`;
      els.kpiPathCostSub.textContent = optDelta;
    }

    const totalWalkable = Math.max(1, countPassableCells());
    const pct = Math.min(100, Math.round((result.nodesExpanded / totalWalkable) * 100));
    els.kpiNodesExpanded.textContent = result.nodesExpanded;
    els.kpiNodesSub.textContent = `${pct}% of ${totalWalkable} passable cells`;
    els.kpiMaxFrontier.textContent = result.maxFrontierSize;
    els.kpiExecTime.textContent = result.execTimeMs.toFixed(2);
  }

  function renderComparisonTable() {
    const ids = ['bfs', 'dfs', 'ucs', 'astar'];
    els.compareTableBody.innerHTML = '';

    ids.forEach((id) => {
      const res = state.comparisonResults[id];
      const meta = ALGORITHM_META[id];
      const tr = document.createElement('tr');
      const isActive = state.activeResult && state.activeResult.algoId === id;
      if (isActive) tr.classList.add('active-row');

      if (!res) {
        tr.innerHTML = `
          <td><div class="algo-name-cell">${meta.short}</div></td>
          <td class="num">—</td>
          <td class="num">—</td>
          <td class="num">—</td>
          <td class="num">—</td>
        `;
      } else {
        const badge = res.found
          ? res.isOptimal
            ? '<span class="opt-tag">OPT</span>'
            : `<span class="subopt-tag">+${res.pathCost - state.optimalCost}</span>`
          : '<span class="subopt-tag">NONE</span>';

        tr.innerHTML = `
          <td><div class="algo-name-cell"><span>${meta.short}</span>${badge}</div></td>
          <td class="num">${res.found ? res.pathCost : '∞'}</td>
          <td class="num">${res.nodesExpanded}</td>
          <td class="num">${res.maxFrontierSize}</td>
          <td class="num">${res.execTimeMs.toFixed(2)}</td>
        `;
      }

      tr.addEventListener('click', () => {
        state.selectedAlgo = id;
        els.algorithmSelect.value = id;
        if (res) {
          displayResultInstant(res);
        } else {
          runSingleAnimated(id);
        }
      });

      els.compareTableBody.appendChild(tr);
    });

    els.optimalSummaryBadge.textContent = Number.isFinite(state.optimalCost)
      ? `Optimal Cost: ${state.optimalCost}`
      : 'No Valid Path';
  }

  function displayResultInstant(result) {
    stopAnimations();
    state.activeResult = result;
    state.exploredKeys = new Set(result.exploredCells.map((n) => n.key));
    state.frontierKeys = new Set(result.finalFrontierCells.map((n) => n.key));
    state.amrState = { ...state.problem.initialState };
    state.amrHeading = 0;

    refreshCellOverlays();
    renderPathPolyline(result.path);
    updateAmrVisual(state.amrState, 0);
    updateKpiCards(result);
    updateStateInspector(state.amrState, `${result.shortName} READY`);
    renderComparisonTable();
  }

  function runSingleAnimated(algoId) {
    stopAnimations();
    const problem = rebuildProblem();
    const result = runSearch(problem, algoId);
    state.comparisonResults[algoId] = result;

    let best = Infinity;
    for (const r of Object.values(state.comparisonResults)) {
      if (r && r.found && r.pathCost < best) best = r.pathCost;
    }
    state.optimalCost = best;
    for (const r of Object.values(state.comparisonResults)) {
      if (r) r.isOptimal = r.found && r.pathCost === best;
    }

    state.activeResult = result;
    state.exploredKeys = new Set();
    state.frontierKeys = new Set([cellKey(state.start.x, state.start.y)]);
    state.amrState = { ...problem.initialState };
    renderPathPolyline([]);
    updateAmrVisual(state.amrState, 0);
    updateKpiCards(result);
    renderComparisonTable();

    const trace = result.trace || [];
    if (trace.length === 0) {
      displayResultInstant(result);
      return;
    }

    const stepsPerFrame = Math.max(1, Math.ceil(trace.length / 28));
    let idx = 0;

    function stepWave() {
      const end = Math.min(trace.length, idx + stepsPerFrame);
      for (; idx < end; idx++) {
        const frame = trace[idx];
        state.frontierKeys.delete(frame.expandedCellKey);
        state.exploredKeys.add(frame.expandedCellKey);
        for (const k of frame.addedCellKeys) {
          if (!state.exploredKeys.has(k)) {
            state.frontierKeys.add(k);
          }
        }
      }
      refreshCellOverlays();

      if (idx < trace.length) {
        state.animTimerId = requestAnimationFrame(stepWave);
      } else {
        state.animTimerId = null;
        renderPathPolyline(result.path);
        animateRoverAlongPath(result.path);
      }
    }

    state.animTimerId = requestAnimationFrame(stepWave);
  }

  function animateRoverAlongPath(path) {
    if (!path || path.length <= 1) {
      updateStateInspector(state.amrState, 'NO ROUTE');
      return;
    }
    let step = 0;
    state.amrState = { ...path[0] };
    updateStateInspector(state.amrState, 'DISPATCHING');

    state.roverTimerId = setInterval(() => {
      if (step >= path.length - 1) {
        clearInterval(state.roverTimerId);
        state.roverTimerId = null;
        state.amrState = { ...path[path.length - 1] };
        updateStateInspector(state.amrState, 'ARRIVED');
        return;
      }

      const prev = path[step];
      step++;
      const next = path[step];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;

      let heading = 0;
      if (dx === 1) heading = 90;
      else if (dx === -1) heading = 270;
      else if (dy === 1) heading = 180;

      state.amrState = { ...next };
      state.amrHeading = heading;

      updateAmrVisual(next, heading);
      updateStateInspector(next, 'IN TRANSIT');
    }, 80);
  }

  function runCompareAll(animateActive = true) {
    const problem = rebuildProblem();
    const { results, optimalCost } = compareAllAlgorithms(problem);
    state.comparisonResults = results;
    state.optimalCost = optimalCost;

    if (animateActive) {
      displayResultInstant(results[state.selectedAlgo]);
    } else {
      renderComparisonTable();
    }

    if (state.activeView === 'benchmark') {
      renderBenchmarkView();
    }
  }

  function onCellHover(x, y) {
    const cell = state.grid[y][x];
    const typeLabel = cell.type.toUpperCase();
    const costTxt = cell.cost === Infinity ? '∞ (IMPASSABLE)' : `${cell.cost}`;
    const previewState = {
      x,
      y,
      battery: state.amrState.battery,
      carryingItem: state.amrState.carryingItem,
      hasPickedUp: state.amrState.hasPickedUp,
    };
    const hVal = state.problem ? state.problem.heuristic(previewState) : manhattanDistance({ x, y }, state.goal);
    els.hoverReadout.textContent = `(${x}, ${y}) · ${typeLabel}${cell.label ? ' ' + cell.label : ''} · cost=${costTxt} · h=${hVal}`;

    if (!state.roverTimerId && state.activeTool === 'inspect') {
      updateStateInspector(previewState, 'CELL INSPECT');
    }
  }

  function onCellLeave() {
    els.hoverReadout.textContent = 'Hover cell to inspect coordinates & traversal cost';
    if (!state.roverTimerId && state.activeTool === 'inspect') {
      updateStateInspector(state.amrState, 'AMR LIVE');
    }
  }

  function onCellClick(x, y) {
    const cell = state.grid[y][x];
    if (state.activeTool === 'inspect') {
      updateStateInspector(
        {
          x,
          y,
          battery: state.amrState.battery,
          carryingItem: state.amrState.carryingItem,
          hasPickedUp: state.amrState.hasPickedUp,
        },
        'CELL LOCKED'
      );
      return;
    }

    if (cell.type === 'rack') return;

    if (state.activeTool === 'cone') {
      if (
        (x === state.start.x && y === state.start.y) ||
        (x === state.goal.x && y === state.goal.y) ||
        (state.pickup && x === state.pickup.x && y === state.pickup.y)
      ) {
        return;
      }
      if (cell.type === 'cone') {
        cell.type = 'floor';
        cell.cost = 1;
      } else if (cell.type === 'floor') {
        cell.type = 'cone';
        cell.cost = Infinity;
      }
    } else if (state.activeTool === 'congestion') {
      if (cell.type === 'cone') return;
      cell.cost = cell.cost === 1 ? 3 : cell.cost === 3 ? 5 : 1;
    } else if (state.activeTool === 'start') {
      if (cell.type === 'cone') return;
      state.start = { x, y };
    } else if (state.activeTool === 'goal') {
      if (cell.type === 'cone') return;
      state.goal = { x, y };
    }

    updateCongestionPill();
    refreshCellOverlays();
    runCompareAll(false);
    runSingleAnimated(state.selectedAlgo);
  }

  function renderBenchmarkView() {
    if (!Object.keys(state.comparisonResults).length) {
      runCompareAll(false);
    }
    const ids = ['bfs', 'dfs', 'ucs', 'astar'];
    const maxExpanded = Math.max(1, ...ids.map((id) => state.comparisonResults[id]?.nodesExpanded || 0));
    const maxCost = Math.max(
      1,
      ...ids.map((id) => {
        const c = state.comparisonResults[id]?.pathCost;
        return Number.isFinite(c) ? c : 0;
      })
    );

    els.benchmarkGrid.innerHTML = '';
    ids.forEach((id) => {
      const r = state.comparisonResults[id];
      const meta = ALGORITHM_META[id];
      const costPct = r && r.found ? Math.round((r.pathCost / maxCost) * 100) : 100;
      const expPct = r ? Math.round((r.nodesExpanded / maxExpanded) * 100) : 0;

      const card = document.createElement('div');
      card.className = 'bench-card';
      card.innerHTML = `
        <div class="card-header">
          <div>
            <h3>${meta.label}</h3>
            <div class="card-subtitle">${r?.isOptimal ? 'Optimal Weighted Solution' : 'Non-optimal or Exploratory'}</div>
          </div>
          <span class="${r?.isOptimal ? 'opt-tag' : 'subopt-tag'}">${r?.found ? (r.isOptimal ? 'OPTIMAL' : 'SUBOPTIMAL') : 'BLOCKED'}</span>
        </div>
        <div class="state-fields">
          <div class="state-field"><span class="field-key">Path Cost</span><span class="field-val mono">${r?.found ? r.pathCost : '∞'}</span></div>
          <div class="state-field"><span class="field-key">Nodes Expanded</span><span class="field-val mono">${r?.nodesExpanded ?? '—'}</span></div>
          <div class="state-field"><span class="field-key">Max Frontier</span><span class="field-val mono">${r?.maxFrontierSize ?? '—'}</span></div>
          <div class="state-field"><span class="field-key">Exec Time</span><span class="field-val mono">${r ? r.execTimeMs.toFixed(2) + ' ms' : '—'}</span></div>
        </div>
        <div>
          <div class="grid-coord-banner"><span>Path Cost Ratio</span><span class="mono">${r?.found ? r.pathCost : '∞'}</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${costPct}%"></div></div>
        </div>
        <div>
          <div class="grid-coord-banner"><span>Search Space Expanded</span><span class="mono">${r?.nodesExpanded ?? 0} states</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${expPct}%; background: linear-gradient(90deg, #a855f7, #38bdf8)"></div></div>
        </div>
      `;
      els.benchmarkGrid.appendChild(card);
    });
  }

  function renderFleetView() {
    els.fleetViewGrid.innerHTML = '';
    FLEET_UNITS.forEach((unit) => {
      const sc = SCENARIOS.find((s) => s.id === unit.scenarioId) || SCENARIOS[0];
      const card = document.createElement('div');
      card.className = 'fleet-card';
      card.innerHTML = `
        <div class="card-header">
          <div>
            <h3>${unit.id} — ${sc.name}</h3>
            <div class="card-subtitle">${unit.zone} · Target Cargo: ${unit.item}</div>
          </div>
          <span class="tuple-pill mono">${unit.status}</span>
        </div>
        <p class="muted" style="margin:0">${sc.description}</p>
        <div class="state-fields">
          <div class="state-field"><span class="field-key">Battery</span><span class="field-val mono">${unit.battery}%</span></div>
          <div class="state-field"><span class="field-key">Route</span><span class="field-val mono">(${sc.start.x},${sc.start.y}) → (${sc.goal.x},${sc.goal.y})</span></div>
        </div>
        <button class="btn btn-secondary" type="button">Load onto Live Floor Map</button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        switchView('floor-map');
        loadScenario(sc.id, true);
      });
      els.fleetViewGrid.appendChild(card);
    });
  }

  function bindEvents() {
    els.navItems.forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    els.algorithmSelect.addEventListener('change', (e) => {
      state.selectedAlgo = e.target.value;
      if (state.comparisonResults[state.selectedAlgo]) {
        displayResultInstant(state.comparisonResults[state.selectedAlgo]);
      } else {
        runSingleAnimated(state.selectedAlgo);
      }
    });

    els.warehouseSelect.addEventListener('change', () => {
      runCompareAll(false);
      runSingleAnimated(state.selectedAlgo);
    });

    els.runRouteBtn.addEventListener('click', () => {
      state.selectedAlgo = els.algorithmSelect.value;
      runSingleAnimated(state.selectedAlgo);
    });

    els.compareAllBtn.addEventListener('click', () => {
      state.selectedAlgo = els.algorithmSelect.value;
      runCompareAll(true);
    });

    els.replayAnimBtn.addEventListener('click', () => {
      runSingleAnimated(state.selectedAlgo);
    });

    els.toolBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTool = btn.dataset.tool;
        els.toolBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    if (els.benchmarkRunAllBtn) {
      els.benchmarkRunAllBtn.addEventListener('click', () => {
        runCompareAll(false);
        renderBenchmarkView();
      });
    }
  }

  bindEvents();
  loadScenario(SCENARIOS[0].id, true);
})();

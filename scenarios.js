(function (global) {
  'use strict';

  const GRID_COLS = 24;
  const GRID_ROWS = 15;

  // Rack bays: pairs of columns across upper (y=2..4) and lower (y=10..12) zones
  const RACK_BAYS = [
    { cols: [3, 4], rows: [2, 3, 4], label: 'A1' },
    { cols: [7, 8], rows: [2, 3, 4], label: 'A2' },
    { cols: [11, 12], rows: [2, 3, 4], label: 'A3' },
    { cols: [15, 16], rows: [2, 3, 4], label: 'A4' },
    { cols: [19, 20], rows: [2, 3, 4], label: 'A5' },

    { cols: [3, 4], rows: [10, 11, 12], label: 'B1' },
    { cols: [7, 8], rows: [10, 11, 12], label: 'B2' },
    { cols: [11, 12], rows: [10, 11, 12], label: 'B3' },
    { cols: [15, 16], rows: [10, 11, 12], label: 'B4' },
    { cols: [19, 20], rows: [10, 11, 12], label: 'B5' },
  ];

  const CHARGING_DOCKS = [
    { x: 1, y: 1, code: 'CHG-01' },
    { x: 1, y: 13, code: 'CHG-02' },
    { x: 13, y: 0, code: 'CHG-03' },
  ];

  const PACKING_STATIONS = [
    { x: 22, y: 2, code: 'PACK-01' },
    { x: 22, y: 7, code: 'PACK-02' },
    { x: 22, y: 12, code: 'PACK-03' },
  ];

  const SCENARIOS = [
    {
      id: 'peak-congestion',
      name: 'Peak Hour Congestion',
      tag: 'HIGH TRAFFIC',
      description: 'Central highway saturated with forklift queues (×5 cost). Tests cost-aware detouring.',
      amrId: 'AMR-07',
      start: { x: 2, y: 7 },
      pickup: null,
      goal: { x: 22, y: 7 },
      battery: 88,
      carryingItem: 'MED-CRATE',
      initialHasPickedUp: true,
      cones: [
        [5, 6],
        [5, 8],
        [14, 6],
        [14, 8],
      ],
      congestion: [
        // Central highway bottleneck (cost 5)
        ...Array.from({ length: 13 }, (_, i) => [6 + i, 7, 5]),
        // Adjacent staging spillover (cost 3)
        [7, 6, 3], [8, 6, 3], [9, 6, 3], [10, 6, 3], [11, 6, 3], [12, 6, 3],
        [7, 8, 3], [8, 8, 3], [9, 8, 3], [10, 8, 3], [11, 8, 3], [12, 8, 3],
        [16, 6, 3], [17, 6, 3], [16, 8, 3], [17, 8, 3],
      ],
    },
    {
      id: 'blocked-aisle',
      name: 'Blocked Cross-Aisle',
      tag: 'OBSTACLE',
      description: 'Safety cones seal central cross-aisles after pallet spill; forces multi-bay reroute.',
      amrId: 'AMR-03',
      start: { x: 2, y: 3 },
      pickup: null,
      goal: { x: 22, y: 12 },
      battery: 92,
      carryingItem: 'ELEC-TRAY',
      initialHasPickedUp: true,
      cones: [
        [5, 5], [6, 5], [9, 5], [10, 5],
        [6, 7], [9, 7], [13, 7], [14, 7],
        [13, 8], [13, 9], [17, 6], [17, 7],
        [18, 9], [21, 9],
      ],
      congestion: [
        [10, 6, 3], [10, 7, 3], [10, 8, 3],
        [14, 1, 3], [15, 1, 3], [16, 1, 3],
        [17, 13, 5], [18, 13, 5], [19, 13, 5],
      ],
    },
    {
      id: 'low-battery',
      name: 'Low Battery Reroute',
      tag: 'POWER CRIT',
      description: 'AMR-11 at 24% battery hauling heavy bin; must minimize energy & congestion drain.',
      amrId: 'AMR-11',
      start: { x: 2, y: 13 },
      pickup: null,
      goal: { x: 22, y: 2 },
      battery: 32,
      carryingItem: 'FRAGILE-BIN',
      initialHasPickedUp: true,
      cones: [
        [5, 10], [5, 11], [9, 8], [10, 8],
        [13, 4], [14, 4], [17, 5], [18, 5],
      ],
      congestion: [
        [5, 13, 5], [6, 13, 5], [7, 13, 5], [8, 13, 5],
        [9, 6, 5], [10, 6, 5], [11, 6, 5], [12, 6, 5],
        [13, 6, 3], [14, 6, 3], [15, 6, 3],
        [18, 7, 5], [19, 7, 5], [20, 7, 5],
      ],
    },
    {
      id: 'cold-chain',
      name: 'Cold-Chain Express',
      tag: '2-LEG PICKUP',
      description: 'Empty AMR-02 picks up COLD-BOX at Rack A2 lane (6,3), then delivers to PACK-01.',
      amrId: 'AMR-02',
      start: { x: 2, y: 12 },
      pickup: { x: 6, y: 3 },
      goal: { x: 22, y: 2 },
      battery: 79,
      carryingItem: 'COLD-BOX',
      initialHasPickedUp: false,
      cones: [
        [9, 9], [10, 9], [13, 5], [14, 5],
        [17, 1], [18, 1],
      ],
      congestion: [
        [6, 7, 5], [7, 7, 5], [8, 7, 5], [9, 7, 5], [10, 7, 5],
        [13, 7, 3], [14, 7, 3], [17, 6, 5], [17, 7, 5], [17, 8, 5],
        [21, 5, 3], [21, 6, 3],
      ],
    },
  ];

  const FLEET_UNITS = [
    { id: 'AMR-02', zone: 'Zone B', battery: 79, status: 'ACTIVE', item: 'COLD-BOX', scenarioId: 'cold-chain' },
    { id: 'AMR-03', zone: 'Zone A', battery: 92, status: 'ACTIVE', item: 'ELEC-TRAY', scenarioId: 'blocked-aisle' },
    { id: 'AMR-07', zone: 'Main Lane', battery: 88, status: 'ACTIVE', item: 'MED-CRATE', scenarioId: 'peak-congestion' },
    { id: 'AMR-11', zone: 'Dock CHG-02', battery: 32, status: 'LOW BATT', item: 'FRAGILE-BIN', scenarioId: 'low-battery' },
  ];

  function createBaseGrid() {
    const grid = [];
    for (let y = 0; y < GRID_ROWS; y++) {
      const row = [];
      for (let x = 0; x < GRID_COLS; x++) {
        row.push({
          x,
          y,
          type: 'floor', // floor | rack | charge | pack | cone
          cost: 1,
          label: '',
          rackCode: '',
        });
      }
      grid.push(row);
    }

    for (const bay of RACK_BAYS) {
      for (const y of bay.rows) {
        for (const x of bay.cols) {
          grid[y][x].type = 'rack';
          grid[y][x].cost = Infinity;
          grid[y][x].rackCode = bay.label;
        }
      }
    }

    for (const dock of CHARGING_DOCKS) {
      grid[dock.y][dock.x].type = 'charge';
      grid[dock.y][dock.x].cost = 1;
      grid[dock.y][dock.x].label = dock.code;
    }

    for (const pack of PACKING_STATIONS) {
      grid[pack.y][pack.x].type = 'pack';
      grid[pack.y][pack.x].cost = 1;
      grid[pack.y][pack.x].label = pack.code;
    }

    return grid;
  }

  function buildScenarioGrid(scenario) {
    const grid = createBaseGrid();

    for (const [x, y, cost] of scenario.congestion || []) {
      const cell = grid[y]?.[x];
      if (cell && cell.type !== 'rack') {
        cell.cost = cost || 3;
      }
    }

    for (const [x, y] of scenario.cones || []) {
      const cell = grid[y]?.[x];
      if (cell && cell.type !== 'rack' && cell.type !== 'charge' && cell.type !== 'pack') {
        cell.type = 'cone';
        cell.cost = Infinity;
      }
    }

    // Ensure start and goal remain passable
    const s = grid[scenario.start.y][scenario.start.x];
    if (s.type === 'rack' || s.type === 'cone') {
      s.type = 'floor';
      s.cost = 1;
    }
    const g = grid[scenario.goal.y][scenario.goal.x];
    if (g.type === 'rack' || g.type === 'cone') {
      g.type = 'pack';
      g.cost = 1;
    }

    return grid;
  }

  global.AeroScenarios = {
    GRID_COLS,
    GRID_ROWS,
    RACK_BAYS,
    CHARGING_DOCKS,
    PACKING_STATIONS,
    SCENARIOS,
    FLEET_UNITS,
    buildScenarioGrid,
  };
})(window);

// AUTO-GENERATED FROM src/core/ai/*.ts via scripts/build_ai_browser.py
(function (global) {
  'use strict';

class MinHeap {
  data= [];
  compare;

  constructor(compareFn) {
    this.compare = compareFn;
  }

  get size() {
    return this.data.length;
  }

  push(item) {
    this.data.push(item);
    this.bubbleUp(this.data.length - 1);
  }

  pop() {
    if (this.data.length === 0) return null;
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last !== undefined) {
      this.data[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  bubbleUp(idx) {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.compare(this.data[idx], this.data[parent]) < 0) {
        const tmp = this.data[idx];
        this.data[idx] = this.data[parent];
        this.data[parent] = tmp;
        idx = parent;
      } else {
        break;
      }
    }
  }

  sinkDown(idx) {
    const n = this.data.length;
    while (true) {
      let smallest = idx;
      const left = idx * 2 + 1;
      const right = idx * 2 + 2;

      if (left < n && this.compare(this.data[left], this.data[smallest]) < 0) {
        smallest = left;
      }
      if (right < n && this.compare(this.data[right], this.data[smallest]) < 0) {
        smallest = right;
      }
      if (smallest !== idx) {
        const tmp = this.data[idx];
        this.data[idx] = this.data[smallest];
        this.data[smallest] = tmp;
        idx = smallest;
      } else {
        break;
      }
    }
  }
}

const ACTION_DELTAS = {
  NORTH: { dx: 0, dy: -1 },
  EAST: { dx: 1, dy: 0 },
  SOUTH: { dx: 0, dy: 1 },
  WEST: { dx: -1, dy: 0 },
};

const ACTION_ORDER = ['NORTH', 'EAST', 'SOUTH', 'WEST'];

function cellKey(x, y) {
  return `${x},${y}`;
}

function stateKey(state) {
  return `${state.x},${state.y},${state.hasPickedUp ? 1 : 0}`;
}

function manhattanDistance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function isCellPassable(cell) {
  return Boolean(cell && cell.type !== 'rack' && cell.type !== 'cone');
}

function roundBattery(val) {
  return Math.max(0, Math.min(100, Math.round(val * 10) / 10));
}

function computeBatteryDrain(cellCost, carryingItem) {
  const baseDrain = 0.6;
  const congestionDrain = cellCost > 1 ? 0.5 : 0;
  const payloadDrain = carryingItem !== null ? 0.2 : 0;
  return baseDrain + congestionDrain + payloadDrain;
}

/**
 * Constructs the formal 5-tuple AI Search Problem:
 * (Initial State, Actions, Transition Model, Goal Test, Step Cost)
 * over the 5-element State Space (x, y, battery, carryingItem, hasPickedUp).
 */
function createWarehouseProblem(config) {
  const rows = config.grid.length;
  const cols = rows > 0 ? config.grid[0].length : 0;
  const pickup = config.pickup ?? null;

  const startsWithCargo =
    config.initialHasPickedUp !== undefined
      ? config.initialHasPickedUp
      : pickup === null || (config.start.x === pickup.x && config.start.y === pickup.y);

  const initialState = {
    x: config.start.x,
    y: config.start.y,
    battery: roundBattery(config.initialBattery),
    carryingItem: startsWithCargo ? config.targetItem : null,
    hasPickedUp: startsWithCargo,
  };

  function getCell(x, y) {
    if (x < 0 || x >= cols || y < 0 || y >= rows) return undefined;
    return config.grid[y][x];
  }

  function transitionModel(state, action) {
    const delta = ACTION_DELTAS[action];
    const nx = state.x + delta.dx;
    const ny = state.y + delta.dy;
    const nextCell = getCell(nx, ny);

    if (!nextCell || !isCellPassable(nextCell)) {
      throw new Error(`Invalid transition ${action} from (${state.x}, ${state.y})`);
    }

    const pickedUpNow =
      state.hasPickedUp || (pickup !== null && nx === pickup.x && ny === pickup.y);
    const nextCarrying = pickedUpNow ? config.targetItem : null;
    const drain = computeBatteryDrain(nextCell.cost, nextCarrying);
    const nextBattery = nextCell.type === 'charge' ? 100 : roundBattery(state.battery - drain);

    return {
      x: nx,
      y: ny,
      battery: nextBattery,
      carryingItem: nextCarrying,
      hasPickedUp: pickedUpNow,
    };
  }

  function actions(state) {
    const valid = [];
    for (let i = 0; i < ACTION_ORDER.length; i++) {
      const act = ACTION_ORDER[i];
      const delta = ACTION_DELTAS[act];
      const nx = state.x + delta.dx;
      const ny = state.y + delta.dy;
      const cell = getCell(nx, ny);
      if (!cell || !isCellPassable(cell)) continue;

      const pickedUp =
        state.hasPickedUp || (pickup !== null && nx === pickup.x && ny === pickup.y);
      const nextCarrying = pickedUp ? config.targetItem : null;
      const drain = computeBatteryDrain(cell.cost, nextCarrying);

      if (cell.type === 'charge' || state.battery - drain > 0) {
        valid.push(act);
      }
    }
    return valid;
  }

  function goalTest(state) {
    return state.x === config.goal.x && state.y === config.goal.y && state.hasPickedUp;
  }

  function stepCost(_state, _action, nextState) {
    const targetCell = getCell(nextState.x, nextState.y);
    if (!targetCell || !isCellPassable(targetCell)) return Infinity;
    return targetCell.cost;
  }

  function heuristic(state) {
    if (state.hasPickedUp || pickup === null) {
      return manhattanDistance(state, config.goal);
    }
    return manhattanDistance(state, pickup) + manhattanDistance(pickup, config.goal);
  }

  function expand(state) {
    const applicable = actions(state);
    const transitions = [];
    for (let i = 0; i < applicable.length; i++) {
      const action = applicable[i];
      const nextState = transitionModel(state, action);
      const cost = stepCost(state, action, nextState);
      transitions.push({ action, nextState, cost });
    }
    return transitions;
  }

  return {
    config,
    initialState,
    actions,
    transitionModel,
    goalTest,
    stepCost,
    heuristic,
    expand,
  };
}

const ALGORITHM_META = {
  bfs: { id: 'bfs', short: 'BFS', label: 'BFS (Breadth-First)' },
  dfs: { id: 'dfs', short: 'DFS', label: 'DFS (Depth-First)' },
  ucs: { id: 'ucs', short: 'UCS', label: 'Uniform Cost Search' },
  astar: { id: 'astar', short: 'A*', label: 'A* Search' },
};

function reconstructStatePath(stateByKey, parentByKey, startKey, goalKey) {
  const path = [];
  let cur = goalKey;
  while (cur !== undefined) {
    const st = stateByKey.get(cur);
    if (st) path.push(st);
    if (cur === startKey) break;
    cur = parentByKey.get(cur);
  }
  path.reverse();
  return path;
}

function uniqueCoordsFromStates(states) {
  const seen = new Set();
  const coords = [];
  for (let i = 0; i < states.length; i++) {
    const st = states[i];
    const ck = cellKey(st.x, st.y);
    if (!seen.has(ck)) {
      seen.add(ck);
      coords.push({ x: st.x, y: st.y, key: ck });
    }
  }
  return coords;
}

function runBfsCore(problem) {
  const start = problem.initialState;
  const startKey = stateKey(start);

  const stateByKey = new Map([[startKey, start]]);
  const parentByKey = new Map();
  const gScore = new Map([[startKey, 0]]);
  const explored = new Set();
  const exploredStates = [];
  const trace = [];

  const queue = [
    { state: start, key: startKey, g: 0 },
  ];
  let head = 0;
  const inFrontier = new Set([startKey]);

  let maxFrontierSize = 1;
  let goalKey = null;

  while (head < queue.length) {
    const activeFrontierCount = queue.length - head;
    if (activeFrontierCount > maxFrontierSize) maxFrontierSize = activeFrontierCount;

    const curr = queue[head++];
    inFrontier.delete(curr.key);
    if (explored.has(curr.key)) continue;

    explored.add(curr.key);
    exploredStates.push(curr.state);

    const addedCellKeys = [];
    if (problem.goalTest(curr.state)) {
      goalKey = curr.key;
      trace.push({
        expandedCellKey: cellKey(curr.state.x, curr.state.y),
        expandedState: curr.state,
        addedCellKeys,
      });
      break;
    }

    const transitions = problem.expand(curr.state);
    for (let i = 0; i < transitions.length; i++) {
      const tr = transitions[i];
      const nKey = stateKey(tr.nextState);
      if (!explored.has(nKey) && !inFrontier.has(nKey)) {
        stateByKey.set(nKey, tr.nextState);
        parentByKey.set(nKey, curr.key);
        gScore.set(nKey, curr.g + tr.cost);
        inFrontier.add(nKey);
        queue.push({ state: tr.nextState, key: nKey, g: curr.g + tr.cost });
        addedCellKeys.push(cellKey(tr.nextState.x, tr.nextState.y));
      }
    }

    trace.push({
      expandedCellKey: cellKey(curr.state.x, curr.state.y),
      expandedState: curr.state,
      addedCellKeys,
    });
  }

  const frontierStates = [];
  for (let i = head; i < queue.length; i++) {
    frontierStates.push(queue[i].state);
  }

  const found = goalKey !== null;
  const path = found && goalKey ? reconstructStatePath(stateByKey, parentByKey, startKey, goalKey) : [];
  const pathCost = found && goalKey ? (gScore.get(goalKey) ?? Infinity) : Infinity;

  return {
    found,
    path,
    pathCost,
    steps: found ? Math.max(0, path.length - 1) : 0,
    nodesExpanded: exploredStates.length,
    maxFrontierSize,
    exploredCells: uniqueCoordsFromStates(exploredStates),
    finalFrontierCells: uniqueCoordsFromStates(frontierStates),
    trace,
  };
}

function runDfsCore(problem) {
  const start = problem.initialState;
  const startKey = stateKey(start);

  const stateByKey = new Map([[startKey, start]]);
  const parentByKey = new Map();
  const gScore = new Map([[startKey, 0]]);
  const explored = new Set();
  const exploredStates = [];
  const trace = [];

  const stack = [
    { state: start, key: startKey, g: 0 },
  ];
  const inStack = new Set([startKey]);

  let maxFrontierSize = 1;
  let goalKey = null;

  while (stack.length > 0) {
    if (stack.length > maxFrontierSize) maxFrontierSize = stack.length;

    const curr = stack.pop();
    if (!curr) break;
    inStack.delete(curr.key);
    if (explored.has(curr.key)) continue;

    explored.add(curr.key);
    exploredStates.push(curr.state);

    const addedCellKeys = [];
    if (problem.goalTest(curr.state)) {
      goalKey = curr.key;
      trace.push({
        expandedCellKey: cellKey(curr.state.x, curr.state.y),
        expandedState: curr.state,
        addedCellKeys,
      });
      break;
    }

    const transitions = problem.expand(curr.state);
    for (let i = transitions.length - 1; i >= 0; i--) {
      const tr = transitions[i];
      const nKey = stateKey(tr.nextState);
      if (!explored.has(nKey) && !inStack.has(nKey)) {
        stateByKey.set(nKey, tr.nextState);
        parentByKey.set(nKey, curr.key);
        gScore.set(nKey, curr.g + tr.cost);
        inStack.add(nKey);
        stack.push({ state: tr.nextState, key: nKey, g: curr.g + tr.cost });
        addedCellKeys.push(cellKey(tr.nextState.x, tr.nextState.y));
      }
    }

    trace.push({
      expandedCellKey: cellKey(curr.state.x, curr.state.y),
      expandedState: curr.state,
      addedCellKeys,
    });
  }

  const frontierStates = stack.map((n) => n.state);
  const found = goalKey !== null;
  const path = found && goalKey ? reconstructStatePath(stateByKey, parentByKey, startKey, goalKey) : [];
  const pathCost = found && goalKey ? (gScore.get(goalKey) ?? Infinity) : Infinity;

  return {
    found,
    path,
    pathCost,
    steps: found ? Math.max(0, path.length - 1) : 0,
    nodesExpanded: exploredStates.length,
    maxFrontierSize,
    exploredCells: uniqueCoordsFromStates(exploredStates),
    finalFrontierCells: uniqueCoordsFromStates(frontierStates),
    trace,
  };
}

function runBestFirstCore(problem, useHeuristic) {
  const start = problem.initialState;
  const startKey = stateKey(start);

  const stateByKey = new Map([[startKey, start]]);
  const parentByKey = new Map();
  const gScore = new Map([[startKey, 0]]);
  const explored = new Set();
  const exploredStates = [];
  const trace = [];

  let seqCounter = 0;
  const heap = new MinHeap((a, b) => {
    if (a.f !== b.f) return a.f - b.f;
    if (a.h !== b.h) return a.h - b.h;
    return a.seq - b.seq;
  });

  const startH = useHeuristic ? problem.heuristic(start) : 0;
  heap.push({
    state: start,
    key: startKey,
    g: 0,
    h: startH,
    f: startH,
    seq: seqCounter++,
  });

  const activeFrontier = new Map([[startKey, start]]);
  let maxFrontierSize = 1;
  let goalKey = null;

  while (heap.size > 0) {
    if (activeFrontier.size > maxFrontierSize) maxFrontierSize = activeFrontier.size;

    const curr = heap.pop();
    if (!curr) break;
    if (explored.has(curr.key)) continue;
    if (curr.g > (gScore.get(curr.key) ?? Infinity)) continue;

    activeFrontier.delete(curr.key);
    explored.add(curr.key);
    exploredStates.push(curr.state);

    const addedCellKeys = [];
    if (problem.goalTest(curr.state)) {
      goalKey = curr.key;
      trace.push({
        expandedCellKey: cellKey(curr.state.x, curr.state.y),
        expandedState: curr.state,
        addedCellKeys,
      });
      break;
    }

    const transitions = problem.expand(curr.state);
    for (let i = 0; i < transitions.length; i++) {
      const tr = transitions[i];
      const nKey = stateKey(tr.nextState);
      if (explored.has(nKey)) continue;

      const tentativeG = curr.g + tr.cost;
      if (tentativeG < (gScore.get(nKey) ?? Infinity)) {
        gScore.set(nKey, tentativeG);
        stateByKey.set(nKey, tr.nextState);
        parentByKey.set(nKey, curr.key);

        const h = useHeuristic ? problem.heuristic(tr.nextState) : 0;
        const f = tentativeG + h;
        heap.push({
          state: tr.nextState,
          key: nKey,
          g: tentativeG,
          h,
          f,
          seq: seqCounter++,
        });
        activeFrontier.set(nKey, tr.nextState);
        addedCellKeys.push(cellKey(tr.nextState.x, tr.nextState.y));
      }
    }

    trace.push({
      expandedCellKey: cellKey(curr.state.x, curr.state.y),
      expandedState: curr.state,
      addedCellKeys,
    });
  }

  const frontierStates = Array.from(activeFrontier.values());
  const found = goalKey !== null;
  const path = found && goalKey ? reconstructStatePath(stateByKey, parentByKey, startKey, goalKey) : [];
  const pathCost = found && goalKey ? (gScore.get(goalKey) ?? Infinity) : Infinity;

  return {
    found,
    path,
    pathCost,
    steps: found ? Math.max(0, path.length - 1) : 0,
    nodesExpanded: exploredStates.length,
    maxFrontierSize,
    exploredCells: uniqueCoordsFromStates(exploredStates),
    finalFrontierCells: uniqueCoordsFromStates(frontierStates),
    trace,
  };
}

function runSearch(problem, algoId) {
  const meta = ALGORITHM_META[algoId];
  const t0 = performance.now();

  let core;
  if (algoId === 'bfs') {
    core = runBfsCore(problem);
  } else if (algoId === 'dfs') {
    core = runDfsCore(problem);
  } else if (algoId === 'ucs') {
    core = runBestFirstCore(problem, false);
  } else {
    core = runBestFirstCore(problem, true);
  }

  const t1 = performance.now();
  const execTimeMs = Number((t1 - t0).toFixed(3));

  return {
    ...core,
    algoId: meta.id,
    shortName: meta.short,
    label: meta.label,
    execTimeMs,
  };
}

function compareAllAlgorithms(problem) {
  const ids = ['bfs', 'dfs', 'ucs', 'astar'];
  const results = {};
  let optimalCost = Infinity;

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const res = runSearch(problem, id);
    results[id] = res;
    if (res.found && res.pathCost < optimalCost) {
      optimalCost = res.pathCost;
    }
  }

  for (let i = 0; i < ids.length; i++) {
    const res = results[ids[i]];
    res.isOptimal = res.found && res.pathCost === optimalCost;
  }

  return { results, optimalCost };
}

  global.AeroAlgorithms = {
    ALGORITHM_META,
    ACTION_DELTAS,
    ACTION_ORDER,
    cellKey,
    stateKey,
    manhattanDistance,
    isCellPassable,
    createWarehouseProblem,
    runSearch,
    compareAllAlgorithms,
  };
})(window);

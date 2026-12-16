import {
  AMRState,
  ActionName,
  ActionTransition,
  GridCoord,
  ProblemConfig,
  SearchProblem,
  WarehouseCell,
} from './types';

export const ACTION_DELTAS: Record<ActionName, { readonly dx: number; readonly dy: number }> = {
  NORTH: { dx: 0, dy: -1 },
  EAST: { dx: 1, dy: 0 },
  SOUTH: { dx: 0, dy: 1 },
  WEST: { dx: -1, dy: 0 },
};

export const ACTION_ORDER: ReadonlyArray<ActionName> = ['NORTH', 'EAST', 'SOUTH', 'WEST'];

export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function stateKey(state: AMRState): string {
  return `${state.x},${state.y},${state.hasPickedUp ? 1 : 0}`;
}

export function manhattanDistance(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function isCellPassable(cell: WarehouseCell | undefined): boolean {
  return Boolean(cell && cell.type !== 'rack' && cell.type !== 'cone');
}

function roundBattery(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val * 10) / 10));
}

function computeBatteryDrain(cellCost: number, carryingItem: string | null): number {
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
export function createWarehouseProblem(config: ProblemConfig): SearchProblem {
  const rows = config.grid.length;
  const cols = rows > 0 ? config.grid[0].length : 0;
  const pickup = config.pickup ?? null;

  const startsWithCargo =
    config.initialHasPickedUp !== undefined
      ? config.initialHasPickedUp
      : pickup === null || (config.start.x === pickup.x && config.start.y === pickup.y);

  const initialState: AMRState = {
    x: config.start.x,
    y: config.start.y,
    battery: roundBattery(config.initialBattery),
    carryingItem: startsWithCargo ? config.targetItem : null,
    hasPickedUp: startsWithCargo,
  };

  function getCell(x: number, y: number): WarehouseCell | undefined {
    if (x < 0 || x >= cols || y < 0 || y >= rows) return undefined;
    return config.grid[y][x];
  }

  function transitionModel(state: AMRState, action: ActionName): AMRState {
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

  function actions(state: AMRState): ReadonlyArray<ActionName> {
    const valid: ActionName[] = [];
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

  function goalTest(state: AMRState): boolean {
    return state.x === config.goal.x && state.y === config.goal.y && state.hasPickedUp;
  }

  function stepCost(_state: AMRState, _action: ActionName, nextState: AMRState): number {
    const targetCell = getCell(nextState.x, nextState.y);
    if (!targetCell || !isCellPassable(targetCell)) return Infinity;
    return targetCell.cost;
  }

  function heuristic(state: AMRState): number {
    if (state.hasPickedUp || pickup === null) {
      return manhattanDistance(state, config.goal);
    }
    return manhattanDistance(state, pickup) + manhattanDistance(pickup, config.goal);
  }

  function expand(state: AMRState): ReadonlyArray<ActionTransition> {
    const applicable = actions(state);
    const transitions: ActionTransition[] = [];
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

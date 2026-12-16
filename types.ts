export type CellType = 'floor' | 'rack' | 'charge' | 'pack' | 'cone';

export type AlgorithmId = 'bfs' | 'dfs' | 'ucs' | 'astar';

export type ActionName = 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';

export interface GridCoord {
  readonly x: number;
  readonly y: number;
}

export interface WarehouseCell {
  readonly x: number;
  readonly y: number;
  readonly type: CellType;
  readonly cost: number;
  readonly label?: string;
  readonly rackCode?: string;
}

export type WarehouseGrid = ReadonlyArray<ReadonlyArray<WarehouseCell>>;

/**
 * Formal 5-element AI State Space:
 * s = (x, y, battery, carryingItem, hasPickedUp)
 */
export interface AMRState {
  readonly x: number;
  readonly y: number;
  readonly battery: number;
  readonly carryingItem: string | null;
  readonly hasPickedUp: boolean;
}

export interface ProblemConfig {
  readonly grid: WarehouseGrid;
  readonly start: GridCoord;
  readonly goal: GridCoord;
  readonly pickup?: GridCoord | null;
  readonly initialBattery: number;
  readonly targetItem: string;
  readonly initialHasPickedUp?: boolean;
}

export interface ActionTransition {
  readonly action: ActionName;
  readonly nextState: AMRState;
  readonly cost: number;
}

export interface SearchProblem {
  readonly config: ProblemConfig;
  readonly initialState: AMRState;
  actions(state: AMRState): ReadonlyArray<ActionName>;
  transitionModel(state: AMRState, action: ActionName): AMRState;
  goalTest(state: AMRState): boolean;
  stepCost(state: AMRState, action: ActionName, nextState: AMRState): number;
  heuristic(state: AMRState): number;
  expand(state: AMRState): ReadonlyArray<ActionTransition>;
}

export interface SearchTraceStep {
  readonly expandedCellKey: string;
  readonly expandedState: AMRState;
  readonly addedCellKeys: ReadonlyArray<string>;
}

export interface AlgorithmMeta {
  readonly id: AlgorithmId;
  readonly short: string;
  readonly label: string;
}

export interface SearchResult {
  readonly algoId: AlgorithmId;
  readonly shortName: string;
  readonly label: string;
  readonly found: boolean;
  readonly path: ReadonlyArray<AMRState>;
  readonly pathCost: number;
  readonly steps: number;
  readonly nodesExpanded: number;
  readonly maxFrontierSize: number;
  readonly execTimeMs: number;
  readonly exploredCells: ReadonlyArray<GridCoord & { readonly key: string }>;
  readonly finalFrontierCells: ReadonlyArray<GridCoord & { readonly key: string }>;
  readonly trace: ReadonlyArray<SearchTraceStep>;
  isOptimal?: boolean;
}

export interface ComparisonSummary {
  readonly results: Record<AlgorithmId, SearchResult>;
  readonly optimalCost: number;
}

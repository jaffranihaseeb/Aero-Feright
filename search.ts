import { MinHeap } from './minHeap';
import { cellKey, stateKey } from './problem';
import {
  AMRState,
  AlgorithmId,
  AlgorithmMeta,
  ComparisonSummary,
  GridCoord,
  SearchProblem,
  SearchResult,
  SearchTraceStep,
} from './types';

export const ALGORITHM_META: Record<AlgorithmId, AlgorithmMeta> = {
  bfs: { id: 'bfs', short: 'BFS', label: 'BFS (Breadth-First)' },
  dfs: { id: 'dfs', short: 'DFS', label: 'DFS (Depth-First)' },
  ucs: { id: 'ucs', short: 'UCS', label: 'Uniform Cost Search' },
  astar: { id: 'astar', short: 'A*', label: 'A* Search' },
};

interface SearchNode {
  readonly state: AMRState;
  readonly key: string;
  readonly g: number;
  readonly h: number;
  readonly f: number;
  readonly seq: number;
}

function reconstructStatePath(
  stateByKey: Map<string, AMRState>,
  parentByKey: Map<string, string>,
  startKey: string,
  goalKey: string
): AMRState[] {
  const path: AMRState[] = [];
  let cur: string | undefined = goalKey;
  while (cur !== undefined) {
    const st = stateByKey.get(cur);
    if (st) path.push(st);
    if (cur === startKey) break;
    cur = parentByKey.get(cur);
  }
  path.reverse();
  return path;
}

function uniqueCoordsFromStates(
  states: ReadonlyArray<AMRState>
): Array<GridCoord & { readonly key: string }> {
  const seen = new Set<string>();
  const coords: Array<GridCoord & { readonly key: string }> = [];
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

function runBfsCore(problem: SearchProblem): Omit<SearchResult, 'algoId' | 'shortName' | 'label' | 'execTimeMs'> {
  const start = problem.initialState;
  const startKey = stateKey(start);

  const stateByKey = new Map<string, AMRState>([[startKey, start]]);
  const parentByKey = new Map<string, string>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const explored = new Set<string>();
  const exploredStates: AMRState[] = [];
  const trace: SearchTraceStep[] = [];

  const queue: Array<{ state: AMRState; key: string; g: number }> = [
    { state: start, key: startKey, g: 0 },
  ];
  let head = 0;
  const inFrontier = new Set<string>([startKey]);

  let maxFrontierSize = 1;
  let goalKey: string | null = null;

  while (head < queue.length) {
    const activeFrontierCount = queue.length - head;
    if (activeFrontierCount > maxFrontierSize) maxFrontierSize = activeFrontierCount;

    const curr = queue[head++];
    inFrontier.delete(curr.key);
    if (explored.has(curr.key)) continue;

    explored.add(curr.key);
    exploredStates.push(curr.state);

    const addedCellKeys: string[] = [];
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

  const frontierStates: AMRState[] = [];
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

function runDfsCore(problem: SearchProblem): Omit<SearchResult, 'algoId' | 'shortName' | 'label' | 'execTimeMs'> {
  const start = problem.initialState;
  const startKey = stateKey(start);

  const stateByKey = new Map<string, AMRState>([[startKey, start]]);
  const parentByKey = new Map<string, string>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const explored = new Set<string>();
  const exploredStates: AMRState[] = [];
  const trace: SearchTraceStep[] = [];

  const stack: Array<{ state: AMRState; key: string; g: number }> = [
    { state: start, key: startKey, g: 0 },
  ];
  const inStack = new Set<string>([startKey]);

  let maxFrontierSize = 1;
  let goalKey: string | null = null;

  while (stack.length > 0) {
    if (stack.length > maxFrontierSize) maxFrontierSize = stack.length;

    const curr = stack.pop();
    if (!curr) break;
    inStack.delete(curr.key);
    if (explored.has(curr.key)) continue;

    explored.add(curr.key);
    exploredStates.push(curr.state);

    const addedCellKeys: string[] = [];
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

function runBestFirstCore(
  problem: SearchProblem,
  useHeuristic: boolean
): Omit<SearchResult, 'algoId' | 'shortName' | 'label' | 'execTimeMs'> {
  const start = problem.initialState;
  const startKey = stateKey(start);

  const stateByKey = new Map<string, AMRState>([[startKey, start]]);
  const parentByKey = new Map<string, string>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const explored = new Set<string>();
  const exploredStates: AMRState[] = [];
  const trace: SearchTraceStep[] = [];

  let seqCounter = 0;
  const heap = new MinHeap<SearchNode>((a, b) => {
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

  const activeFrontier = new Map<string, AMRState>([[startKey, start]]);
  let maxFrontierSize = 1;
  let goalKey: string | null = null;

  while (heap.size > 0) {
    if (activeFrontier.size > maxFrontierSize) maxFrontierSize = activeFrontier.size;

    const curr = heap.pop();
    if (!curr) break;
    if (explored.has(curr.key)) continue;
    if (curr.g > (gScore.get(curr.key) ?? Infinity)) continue;

    activeFrontier.delete(curr.key);
    explored.add(curr.key);
    exploredStates.push(curr.state);

    const addedCellKeys: string[] = [];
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

export function runSearch(problem: SearchProblem, algoId: AlgorithmId): SearchResult {
  const meta = ALGORITHM_META[algoId];
  const t0 = performance.now();

  let core: Omit<SearchResult, 'algoId' | 'shortName' | 'label' | 'execTimeMs'>;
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

export function compareAllAlgorithms(problem: SearchProblem): ComparisonSummary {
  const ids: ReadonlyArray<AlgorithmId> = ['bfs', 'dfs', 'ucs', 'astar'];
  const results = {} as Record<AlgorithmId, SearchResult>;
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

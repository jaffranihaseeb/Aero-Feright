# Architecture Overview — AeroFreight AMR Control

## Layered Design

```text
+---------------------------------------------------------------+
| Presentation & Interactive Floor Map (index.html, app.js)     |
| - 2D SVG Grid Renderer, Wave/AMR Animation, Grid Editor       |
| - KPI Cards, State Space Inspector, Comparison Table          |
+-------------------------------+-------------------------------+
                                | ProblemConfig + Live Grid
                                v
+---------------------------------------------------------------+
| Pure AI Core Engine (src/core/ai/*.ts -> algorithms.js)       |
| - types.ts   : 5-element State Space & SearchResult contracts |
| - problem.ts : 5-tuple Problem Formulation & Manhattan h(s)   |
| - minHeap.ts : Binary Min-Heap Priority Queue                 |
| - search.ts  : BFS, DFS, UCS, A* Search & Compare All 4       |
+---------------------------------------------------------------+
```

## Module Responsibilities

### 1. Pure TypeScript AI Engine (`src/core/ai/`)
- **`types.ts`**: Defines `AMRState` (`x`, `y`, `battery`, `carryingItem`, `hasPickedUp`), `WarehouseCell`, `ActionName`, `SearchProblem`, `SearchResult`, and `SearchTraceStep`.
- **`problem.ts`**: Constructs a formal `SearchProblem` from a live 2D grid, start coordinates, optional pickup bay, goal coordinates, initial battery, and payload item. Implements `actions`, `transitionModel`, `goalTest`, `stepCost`, and the admissible `manhattanHeuristic`.
- **`minHeap.ts`**: Deterministic binary min-heap used by `Uniform Cost Search` (ordered by `g(n)`) and `A* Search` (ordered by `f(n) = g(n) + h(n)` with tie-breaking on `h(n)` and insertion sequence).
- **`search.ts`**: Executes `bfs`, `dfs`, `ucs`, and `astar` over the formal `SearchProblem`, recording:
  - `pathCost` (true cumulative `stepCost` along the returned path)
  - `nodesExpanded` (exact count of states popped and expanded from the closed/explored set)
  - `maxFrontierSize` (exact peak open-set queue/stack/heap size)
  - `execTimeMs` (actual `performance.now()` elapsed duration)
  - `trace` (frame-by-frame exploration & frontier deltas for visualization)

### 2. Presentation Layer (`index.html`, `styles.css`, `scenarios.js`, `app.js`)
- Maintains the live 24×15 grid (`360` cells), including interactive user edits (`+ Cone`, `+ Heat`, `Start`, `Goal`).
- Invokes `runSearch` on **Run Route** and `compareAllAlgorithms` on **Compare All 4** directly against the live grid.
- Computes all telemetry dynamically:
  - Active fleet count & average battery from `FLEET_UNITS`.
  - Congestion cell count and walkable cell percentage directly by scanning the live `grid`.
  - Real-time State Space Inspector reflecting `(x, y, battery, carryingItem, hasPickedUp)` as the AMR traverses or as cells are inspected.

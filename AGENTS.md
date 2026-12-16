# AGENTS.md — AeroFreight AMR Control

## Project Purpose
**AeroFreight AMR Control** is an autonomous mobile robot (AMR) logistics dashboard for **Fulfillment Center KHI-04**. It demonstrates classical AI state-space search algorithms (`BFS`, `DFS`, `Uniform Cost Search`, `A* Search`) operating on an interactive 2D warehouse floor plan.

## Architectural Rules (Strict Separation of Concerns)
1. **Pure AI Core (`src/core/ai/`)**:
   - All search algorithms (`BFS`, `DFS`, `Uniform Cost Search`, `A* Search`) and formal problem-formulation functions MUST live in `src/core/ai/` as pure TypeScript modules.
   - Files in `src/core/ai/` MUST NOT import or touch DOM APIs, React, Canvas/SVG elements, or UI state.
2. **Formal 5-Tuple Problem Formulation**:
   - Every planner operates strictly over the formal **State Space**:
     `AMRState = { x, y, battery, carryingItem, hasPickedUp }`
   - Every problem instance explicitly defines the 5-tuple:
     1. **Initial State** (`initialState`)
     2. **Actions** (`actions(state)`)
     3. **Transition Model** (`transitionModel(state, action)`)
     4. **Goal Test** (`goalTest(state)`)
     5. **Step Cost** (`stepCost(state, action, nextState)`)
3. **Zero Fake or Hardcoded Metrics**:
   - All KPI cards (`Path Cost`, `Nodes Expanded`, `Max Frontier Size`, `Execution Time ms`), fleet averages, congestion cell counts, and comparison table rows MUST be computed dynamically from real search execution and live grid/fleet state.
   - Never hardcode, mock, or clamp execution metrics to synthetic values.
4. **Single Source of Truth for Browser Runtime**:
   - When running without a bundler in static browser mode, `algorithms.js` is generated from `src/core/ai/` via `python scripts/build_ai_browser.py` so the UI executes the exact same algorithm logic.

## Verification Commands
- TypeScript check (requires Node.js & `typescript`): `npm run typecheck` / `npm run build`
- Sync browser AI bundle from `src/core/ai/`: `python scripts/build_ai_browser.py`
- Local preview server: `python -m http.server 4173 --bind 127.0.0.1`

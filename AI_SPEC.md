# AI Problem Specification — KHI-04 Autonomous Mobile Robot Routing

## 1. Formal State Space

Each world state $s \in \mathcal{S}$ is represented by the 5-tuple:

$$s = (x, y, \text{battery}, \text{carryingItem}, \text{hasPickedUp})$$

| Field | Type | Domain / Meaning |
| :--- | :--- | :--- |
| `x` | `number` | Column coordinate on the 24×15 grid (`0..23`) |
| `y` | `number` | Row coordinate on the 24×15 grid (`0..14`) |
| `battery` | `number` | Remaining battery percentage (`0..100`) |
| `carryingItem` | `string \| null` | Active payload identifier (e.g. `"MED-CRATE"`, or `null` before pickup) |
| `hasPickedUp` | `boolean` | `true` once the AMR has collected the order payload, `false` if en route to pickup |

---

## 2. Formal 5-Tuple Problem Formulation

### 1) Initial State ($s_0$)
$$s_0 = (x_0, y_0, \text{battery}_0, \text{carryingItem}_0, \text{hasPickedUp}_0)$$
- If the scenario starts with cargo already loaded on the AMR, `hasPickedUp_0 = true` and `carryingItem_0 = targetItem`.
- If the scenario dispatches an empty AMR to a Rack Pickup Bay $(x_p, y_p)$ first, `hasPickedUp_0 = false` and `carryingItem_0 = null`.

### 2) Actions ($A(s)$)
4-connected grid movement primitives:
$$A(s) \subseteq \{\text{NORTH}, \text{EAST}, \text{SOUTH}, \text{WEST}\}$$
An action $a = (dx, dy)$ is applicable in state $s$ iff:
1. Target cell $(x', y') = (x + dx, y + dy)$ is within grid bounds (`0 <= x' < cols`, `0 <= y' < rows`).
2. Target cell is passable (`type !== 'rack' && type !== 'cone'`).
3. Resulting battery remains above zero (or target cell is a charging dock `type === 'charge'`).

### 3) Transition Model ($\text{Result}(s, a)$)
Given state $s = (x, y, b, \text{item}, p)$ and applicable action $a = (dx, dy)$:
- $(x', y') = (x + dx, y + dy)$
- `nextPickedUp` = `true` if `p === true` or `(pickup !== null && x' === pickup.x && y' === pickup.y)`, else `false`
- `nextCarrying` = `targetItem` if `nextPickedUp === true`, else `null`
- Energy drain:
  $$\Delta b = 0.6 + (c(s,a,s') > 1 \ ? \ 0.5 : 0) + (\text{nextCarrying} \neq \text{null} \ ? \ 0.2 : 0)$$
- `nextBattery` = `100` if `grid[y'][x'].type === 'charge'`, else `max(0, round1(b - Δb))`

$$\text{Result}(s, a) = (x', y', \text{nextBattery}, \text{nextCarrying}, \text{nextPickedUp})$$

### 4) Goal Test ($\text{GoalTest}(s)$)
$$\text{GoalTest}(s) \iff (s.x = x_{\text{goal}} \land s.y = y_{\text{goal}} \land s.\text{hasPickedUp} = \text{true})$$

### 5) Step Cost ($c(s, a, s')$)
$$c(s, a, s') = \begin{cases}
1 & \text{if } \text{grid}[y'][x'] \text{ is clear floor, charging dock, or packing station} \\
3 & \text{if } \text{grid}[y'][x'] \text{ is a moderate congestion zone} \\
5 & \text{if } \text{grid}[y'][x'] \text{ is a peak congestion bottleneck} \\
\infty & \text{if } \text{grid}[y'][x'] \text{ is a storage rack or blocked aisle cone}
\end{cases}$$

---

## 3. Admissible Heuristic & Algorithm Properties

For **A\* Search**, the heuristic $h(s)$ is defined as:

$$h(s) = \begin{cases}
|s.x - x_{\text{goal}}| + |s.y - y_{\text{goal}}| & \text{if } s.\text{hasPickedUp} = \text{true} \\
|s.x - x_p| + |s.y - y_p| + |x_p - x_{\text{goal}}| + |y_p - y_{\text{goal}}| & \text{if } s.\text{hasPickedUp} = \text{false}
\end{cases}$$

**Admissibility & Consistency Proof**:
Every valid transition moves by Manhattan distance $\Delta d = 1$ (or reduces remaining two-leg Manhattan distance by at most $1$) and incurs minimum step cost $\min c(s,a,s') = 1$. Therefore $h(s) \le h^*(s)$ for all states $s \in \mathcal{S}$, and $h(s) \le c(s,a,s') + h(s')$, guaranteeing **A\*** finds a minimum-cost optimal route while expanding fewer states than **UCS**.

| Algorithm | Strategy | Optimal (Weighted Grid)? | Complete (Finite Grid)? |
| :--- | :--- | :--- | :--- |
| **BFS** | FIFO Queue (unweighted steps) | No (ignores congestion weights) | Yes |
| **DFS** | LIFO Stack (depth-first) | No | Yes (with cycle detection) |
| **UCS** | Min-Heap on $g(s)$ | Yes | Yes |
| **A\*** | Min-Heap on $f(s) = g(s) + h(s)$ | Yes | Yes |

# Red-Black Tree Operations and Complexity

The canonical implementation is `src/structures/red-black-tree.ts`. It accepts a total-order comparator and stores one entry per key. Keys and entries are frozen on insertion (`Object.freeze`) to preserve tree ordering invariants. Inserting a duplicate key returns `false`, records a step message, clears `lastFrames`, and preserves the existing entry.

Use `ScheduleKey` and `compareScheduleKeys` for scheduling. Keys sort first by finite UTC epoch milliseconds, then by the unique string ID in JavaScript lexicographical order. Prefix IDs with the record kind (`"academic:<id>"` or `"reservation:<id>"`) to distinguish records from different tables that share a numeric ID.

## Complexity by Execution Mode

The bounds below assume `n` indexed entries and constant-time key comparisons.

| Scope / Operation | Worst-Case Time | Auxiliary Working Space | Retained Space |
| --- | --- | --- | --- |
| **Core RBT algorithm** (`size`, `search`, `predecessor`, `successor`, `lowerBound`) | O(1) for `size`; O(log n) for lookups | O(1) | — |
| **Core RBT mutations** (pointer/color updates without logging) | O(log n) | O(1) | — |
| **Implemented `insert` / `delete`** (`captureFrames: false`, step logging active) | O(log n) | O(log n) (`steps: string[]`) | O(log n) in `lastSteps` |
| **Instrumented `insert` / `delete`** (`captureFrames: true`, visualizer playback) | O(n log n) (O(log n) fixup steps × O(n) `exportSnapshot`) | O(n) per snapshot | O(n log n) in `lastFrames` |
| **`rangeFrom(lower)`** (`k` yielded entries) | O(log n + k) | O(log n) explicit stack | — |
| **`inOrder()`** | O(n) | O(log n) explicit stack | — |
| **`exportSnapshot()` / `verifyInvariants()`** | O(n) | O(n) (BFS queue / visited `Set` + recursion) | O(n) frozen snapshot |
| **Backend `schedule-index.ts` read** (`findConflict` w/o `ignore`, `inspectProbe`) | O(log n) | O(1) | — |
| **Backend `schedule-index.ts` read** (`findConflict` w/ `ignore`, `queryWindow`) | O(log n + k) | O(log n) | — |
| **Backend `schedule-index.ts` write** (`insertRecord` / `removeRecord`) | O(n log n) (with `captureFrames: true` + `verifyInvariants()`) | O(n) | O(n log n) latest `playbackFrames` + up to 20 log entries |

Why `schedule-index.ts` enables `captureFrames: true` and `verifyInvariants()`:
- `buildFacilityTree` keeps `captureFrames: false` during bulk SQLite reconstruction to avoid $O(n^2)$ snapshot overhead on startup, then enables `captureFrames: true` so interactive UI mutations expose step-by-step rotation and recoloring playback frames.
- `insertRecord` and `removeRecord` call `verifyInvariants()` ($O(n)$) after each write to guarantee structural integrity before committing the transaction.

From `source-code/`, run `npm.cmd test` with Node.js 24+. The 24-test suite checks balancing during insertion and deletion, duplicate and missing-key frame clearing, ordered iteration, scheduling-key boundaries, and mixed updates against a sorted reference over 6,000 deterministic random operations.

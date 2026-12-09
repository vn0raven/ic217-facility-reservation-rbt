# Campus Facility Reservation and Scheduling Management System Using Red-Black Tree

Vhon Raven Dingal (Data Structures & Algorithms), Raicin Caleb D. Candralo (Backend & SQLite), and Sean Nicolas S. Abalayan (Frontend & Visualizer)  
University of Southeastern Philippines – College of Information and Computing  
IC 217 – Data Structures | Learning Evidence 1: Project 1  
Instructor: Vera Kim S. Tequin | December 2026

**Abstract—** This project presents a campus facility reservation and scheduling system that uses a Red-Black Tree for each facility. It combines confirmed reservations and academic schedule blocks, checks overlapping time intervals, and supports cancellations and rescheduling. The system uses a TypeScript frontend, an Express REST API, and SQLite persistence. The reported verification includes 24 core tests and 8 backend tests, all of which passed. The project also provides a live tree visualizer for demonstrating scheduling queries and rebalancing.

**Index Terms—** Red-Black Tree, facility reservation, scheduling, interval conflict, SQLite.

---

## I. PROBLEM IDENTIFICATION, ANALYSIS, AND EVALUATION

### A. Case Study Problem Statement

Shared academic spaces at the University of Southeastern Philippines – College of Information and Computing (USeP–CIC)—including lecture rooms, programming laboratories, networking laboratories, conference rooms, and audio-visual rooms—are requested concurrently by **Students**, **Faculty**, **Visitors**, and **Department Personnel**. Managing these facilities without an ordered interval index creates four interconnected problems:

1. **Competing Requests and Double-Booking:** Multiple users can submit pending reservations for overlapping time windows in the same facility. Approving one request must immediately prevent any conflicting pending request from also being approved, while still permitting back-to-back bookings.
2. **Unified Timeline Across Heterogeneous Sources:** A room's occupied schedule combines **approved reservations** (`reservations` with `status = 'confirmed'`, displayed as `Approved` in the UI) and **academic class schedule blocks** (`academic_schedule_blocks`). Because both originate from separate database tables, they can share identical timestamps or numeric IDs.
3. **Dynamic Mutations (Cancellation and Rescheduling):** Approved bookings may be cancelled—immediately freeing the slot for rebooking—or rescheduled (`replacesReservationId`), including self-overlapping shifts (e.g., shifting `10:00–12:00` to `11:00–13:00` without colliding with the original booking being replaced).
4. **Chronological Retrieval:** Users and personnel require fast `[start, end)` availability probes as well as ordered daily and weekly `Asia/Manila` schedule views without scanning unrelated facilities or dates.

### B. Formal Invariants and Scheduling Analysis

The solution enforces three structural invariants that reduce conflict checking from a linear scan to two tree neighbor lookups:

1. **Half-Open Intervals `[start, end)`:** All timestamps are stored as canonical UTC epoch milliseconds with `end > start`. Half-open semantics allow adjacent bookings (such as `[08:00, 10:00)` and `[10:00, 12:00)`) because touching endpoints (`previous.end === next.start`) do not overlap.
2. **Pending-Outside-Tree Rule:** Pending, rejected, and cancelled reservations stay in SQLite (`reservations`) and never enter the active scheduling tree. Only confirmed reservations and academic schedule blocks are indexed, maintaining a strict **per-facility non-overlap invariant**.
3. **$O(\log n)$ Two-Neighbor Conflict Check:** Because active intervals in a facility's tree are strictly non-overlapping and sorted by `ScheduleKey` (`{ start, id }`), testing any candidate `[start, end)` reduces to checking at most two neighbors around `probe = { start, id: "" }`:
   - `previous = tree.predecessor(probe)` — if `previous.value.end > start`, the intervals overlap.
   - `next = tree.successor(probe)` — because `""` sorts before `"academic:<id>"` and `"reservation:<id>"`, `successor(probe)` returns the first interval starting at or after `start`; if `next.value.start < end`, the intervals overlap.

### C. Comparative Evaluation of Non-Linear Data Structures

TABLE I.  
COMPARISON OF DATA STRUCTURES

| Data Structure | Search / Insert / Delete | Ordered Range | Predecessor / Successor | Rebalancing Cost | Suitability for Per-Facility Scheduling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Unbalanced BST** | $O(n)$ | $O(n)$ | $O(n)$ | None | Poor. Chronological class/reservation insertions degenerate into a linked list of height $n$ [1]. |
| **AVL Tree** | $O(\log n)$ | $O(\log n + k)$ | $O(\log n)$ | Strict balance ($\lvert\text{BF}\rvert \le 1$); up to $O(\log n)$ rotations on delete | Good, heavier on updates. Tighter height ($\approx 1.4404 \log₂(n + 2) - 0.328$) [2], but more rotations on frequent cancellations/reschedules. |
| **Splay Tree** | $O(n)$ single; $O(\log n)$ amortized | $O(n)$ single | $O(n)$ single | Mutates tree on every read | Weak for read APIs. Read-only probes mutate structure, complicating snapshots and lacking strict $O(\log n)$ worst-case latency [1]. |
| **B-Tree** | $O(\log n)$ | $O(\log n + k)$ | $O(\log n)$ | Multi-key node splits/merges | Disk-oriented. SQLite uses B-Trees on disk; in-memory multi-key splitting adds complexity over binary rotations [3]. |
| **Binary Heap** | Search $O(n)$; Insert/Pop $O(\log n)$ | $O(n \log n)$ / $O(n)$ | $O(n)$ | $O(\log n)$ heapify | Unsuitable. Exposes only global min/max, not arbitrary predecessor, successor, or `[start, end)` range queries [1]. |
| **Red-Black Tree (Selected)** | $O(\log n)$ guaranteed | $O(\log n + k)$ | $O(\log n)$ guaranteed | $\le 2$ insert, $\le 3$ delete rotations + $O(\log n)$ recolor | Selected (Balanced R/W). Guarantees $O(\log n)$ worst-case height ($h \le 2 \log₂(n + 1)$) under sorted inserts, pure reads, and bounded rotations [3]. |

**Justification and Trade-Offs:** A Red-Black Tree—formulated under the dichromatic balanced-tree framework [4] and standardized in Cormen et al. [3]—is selected because facility schedules are frequently inserted chronologically (where an unbalanced BST degrades to $O(n)$), read probes (`findConflict`, `queryWindow`, `inspectProbe`) remain side-effect-free (unlike a Splay Tree), and interval conflict detection requires $O(\log n)$ predecessor/successor lookups and ordered `rangeFrom` iteration (which a Binary Heap cannot support). Compared to an AVL Tree [2], a Red-Black Tree trades a small constant factor in maximum height (illustrated in Fig. 1) for $O(1)$ bounded structural rotations per mutation ($\le 2$ on insert, $\le 3$ on delete) [3]. Unlike a CLRS Augmented Interval Tree [3], which stores a `maxEnd` attribute on every node to support overlapping intervals, the strict per-facility non-overlap invariant eliminates `maxEnd` augmentation and reduces conflict detection to two neighbor lookups. Although SQLite maintains an on-disk B-Tree index [8], keeping a per-facility Red-Black Tree in memory enables zero-I/O read probes, step-by-step SVG rebalancing playback, and direct fulfillment of the IC 217 non-linear data-structure implementation requirement. (No synthetic runtime benchmark against BST/AVL was executed; Fig. 1 is a theoretical comparison derived from analytical worst-case height bounds.)

![Fig. 1](diagrams/fig1_height_scaling.png)

*Fig. 1. Theoretical comparison of worst-case tree height scaling across $n = 1\text{..}100$ active intervals per facility: Unbalanced BST ($h = n$) vs. Red-Black Tree ($\min(n, 2 \log₂(n + 1))$), AVL Tree ($\min(n, 1.4404 \log₂(n + 2) - 0.328)$), and ideal complete BST ($\lfloor\log₂ n\rfloor + 1$).*

---

## II. CODE AND SYSTEM DOCUMENTATION

### A. Core Data Structure (`src/structures/red-black-tree.ts`)

`RedBlackTree<K, V>` is a self-contained, domain-agnostic generic class implemented in TypeScript [5] with zero Express, SQLite, or DOM dependencies. It enforces the five Red-Black invariants [3]: every node is red or black; the root is black; every `NIL` leaf is black; red nodes have black children; and all root-to-`NIL` paths share equal black-height.

**Sentinel and Key Design:** All missing children and the root's parent point to a single shared black sentinel (`private readonly nil`). Keys are ordered by a caller-supplied comparator (`compareScheduleKeys`, sorting by finite UTC `start` ms then namespaced `id`), and inserted keys/entries are frozen with `Object.freeze` to prevent in-place mutation.

**Insertion (`insert`, `fixInsertion`):** Inserts the new entry as a red leaf and restores invariants upward via three cases [3]: (1) red uncle → recolor parent and uncle black and grandparent red; (2) black uncle with bent path (LR/RL) → rotate around parent to align; (3) black uncle with straight path (LL/RR) → recolor parent/grandparent and rotate around grandparent, then enforce a black root. Duplicate keys (`order === 0`) return `false`, clear `lastFrames`, and preserve the existing entry. Fig. 2 illustrates Case 2 and Case 3 rebalancing for a Left-Right (LR) violation with `NIL` black sentinels preserving equal black-height across all panels.

![Fig. 2](diagrams/fig2_rbt_insert_lr.png)

*Fig. 2. Left-right insertion rebalancing with black `NIL` sentinels preserving equal black-height: (a) LR red-red violation, (b) left rotation around `P1`, and (c) recoloring and right rotation around `G`.*

**Search and Scheduling Queries:** `search(key)` performs an $O(\log n)$ iterative BST lookup. `predecessor(key)`, `successor(key)`, and `lowerBound(key)` share a single $O(\log n)$ `neighbor(key, side, inclusive)` helper. `inOrder()` yields all entries in sorted order, while `rangeFrom(lower)` skips subtrees below `lower` in $O(\log n)$ and stops early when `queryWindow(windowStart, windowEnd)` reaches `windowEnd` ($O(\log n + k)$). To include intervals that started before `windowStart` and still span into the window, `queryWindow` first checks `predecessor({ start: windowStart, id: "" })` and includes it whenever `prev.end > windowStart`, before iterating `rangeFrom({ start: windowStart, id: "" })`. Fig. 3 shows how `predecessor(probe)` and `successor(probe)` distinguish adjacent slots from overlapping conflicts.

![Fig. 3](diagrams/fig3_interval_conflict.png)

*Fig. 3. Half-open interval conflict detection via `predecessor(probe)` and `successor(probe)`.*

**Deletion (`delete`, `fixDeletion`):** Handles 0-child and 1-child removals via `transplant`, and 2-child removals by replacing with the in-order successor (leftmost node of the right subtree). Missing keys return `false` and clear `lastFrames`. When a black node is removed, `fixDeletion` resolves the four sibling cases (red sibling rotation, black sibling with two black children propagation, near-red/far-black rotation, and far-red terminal rotation) [3] and resets `nil.parent = this.nil`.

**Verification and Playback:** `verifyInvariants()` audits `nil` integrity, black root, parent back-links, key bounds, red-red rules, equal black-heights, cycle freedom (visited `Set`), and node count. `exportSnapshot()` emits a frozen level-order `TreeSnapshot<K, V>`, while `getLastOperationSteps()` and `getLastOperationFrames()` (when `captureFrames: true`) expose step-by-step rotation/recolor traces for the UI visualizer.

**Asymptotic Complexity by Execution Mode:** Table II distinguishes the core data-structure algorithm from step logging, visualizer playback (`captureFrames: true`), and the backend indexing path:

TABLE II.  
TIME AND SPACE COMPLEXITY

| Scope / Operation | Worst-Case Time | Auxiliary Working Space | Retained Space / Notes |
| :--- | :--- | :--- | :--- |
| **`size`** | $O(1)$ | $O(1)$ | `height` in `TreeSnapshot` counts nodes (`0` empty, `maxDepth + 1` otherwise). |
| **Core RBT (`search`, `predecessor`, `successor`, `lowerBound`)** | $O(\log n)$ | $O(1)$ | Returns `undefined` when no qualifying entry exists. |
| **Core RBT mutations (pointer/color updates)** | $O(\log n)$ | $O(1)$ | $\le 2$ rotations on insert, $\le 3$ on delete [3]. |
| **Implemented `insert` / `delete` (`captureFrames: false`)** | $O(\log n)$ | $O(\log n)$ (`steps: string[]`) | Retains up to $O(\log n)$ step strings in `lastSteps`. |
| **Instrumented `insert` / `delete` (`captureFrames: true`)** | $O(n \log n)$ | $O(n \log n)$ peak ($O(n)$ per frame) | Up to $O(\log n)$ fixup steps $\times O(n)$ snapshot; retains $O(n \log n)$ in `lastFrames`. |
| **`rangeFrom(lower)` ($k$ yielded items)** | $O(\log n + k)$ | $O(\log n)$ explicit stack | Early stop when `entry.key.start ≥ windowEnd`. |
| **`inOrder()`** | $O(n)$ | $O(\log n)$ explicit stack | Full ascending traversal. |
| **`exportSnapshot()` / `verifyInvariants()`** | $O(n)$ | $O(n)$ (BFS queue / visited `Set`) | `verifyInvariants()` runs after every backend write. |
| **Backend `schedule-index.ts` write (`insertRecord` / `removeRecord`)** | $O(n \log n)$ | $O(n \log n)$ peak ($O(n)$ per frame) | Enables `captureFrames: true` for live playback + `verifyInvariants()`; retains up to 20 operation logs per facility. |

### B. Backend, Persistence, and API (`backend/src/`)

Fig. 4 illustrates the end-to-end architecture connecting the Vite + TypeScript client [6], Express 5 REST API [7], SQLite persistence via `better-sqlite3` [8], [9], and per-facility Red-Black Trees.

![Fig. 4](diagrams/fig4_system_architecture.png)

*Fig. 4. System architecture linking the Vite 7/TypeScript client, Express 5 REST API, SQLite (schema v3), and per-facility Red-Black Trees.*

**Schedule Index (`backend/src/schedule-index.ts`):** Maintains `Map<number, RedBlackTree<ScheduleKey, ScheduledRecord>>` with one tree per facility. On startup, `rebuildAll()` loads all confirmed reservations and `academic_schedule_blocks` from SQLite with `captureFrames: false` (avoiding $O(n² \log n)$ startup snapshot overhead), verifies non-overlap and `verifyInvariants()`, and then enables `captureFrames: true` for live UI playback. `findConflict(facilityId, start, end, ignore)` performs $O(\log n)$ neighbor checks (using `queryWindow` in $O(\log n + k)$ when `ignore` is supplied for in-place academic edits or same-facility reschedules). `ScheduledRecord` stores `title` for academic blocks so pre-deletion playback frames still hydrate cleanly even after a block row is deleted from SQLite.

**SQLite Persistence (`backend/src/db.ts`, `backend/src/repositories.ts`):** Uses SQLite `STRICT` tables with `PRAGMA foreign_keys = ON` [8] and transactional migrations from `user_version` `0`, `1`, or `2` to `3` across four tables:
- `users` (`id`, `name`, `email` unique nocase, `role ∈ {student, faculty, visitor, personnel}`, `department`)
- `facilities` (`id`, `name` unique nocase, `location`, `capacity ≥ 1`, `active ∈ {0, 1}`)
- `reservations` (`id`, `user_id`, `facility_id`, `purpose` 1–250 chars, `start_ms`, `end_ms > start_ms`, `status ∈ {pending, confirmed, rejected, cancelled}`, `replaces_reservation_id`, `created_at_ms`)
- `academic_schedule_blocks` (`id`, `facility_id`, `title`, `start_ms`, `end_ms > start_ms`)

Note that backend reservation status `confirmed` is displayed as `Approved` in the frontend UI.

**Transaction, Rollback, and Reschedule Lifecycle (`backend/src/app.ts`):** Mutations execute inside `runScheduleTransaction`. Any non-`HttpError` exception thrown inside `repositories.runInTransaction(...)`—whether from SQLite or an in-memory tree operation—rolls back the SQLite transaction and triggers `scheduleIndex.rebuildFacility(fid)` for every tracked facility ID, keeping memory synchronized with persisted state. When a confirmed reservation is cancelled via `PATCH /api/reservations/:id/status`, `repositories.cancelPendingReplacements(existing.id)` automatically cancels any pending reschedule linked to it via `replacesReservationId`; additionally, approving a reschedule whose original reservation is no longer `confirmed` is rejected with `409 INVALID_STATUS_TRANSITION`.

TABLE III.  
REST API ENDPOINTS

| Method & Endpoint | Role Rule | What It Accomplishes |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Health check returning `{ status: "ok" }`. |
| `GET /api/users` | Public | Lists all demonstration users (`shared/types/index.ts` contracts). |
| `GET /api/facilities` | Public | Lists all campus facilities. |
| `POST /api/facilities` | `personnel` | Creates facility and registers an empty RBT after commit (`403`, `409 FACILITY_EXISTS`). |
| `GET /api/facilities/:id` | Public | Retrieves a single facility by ID (`404 FACILITY_NOT_FOUND` if missing). |
| `PATCH /api/facilities/:id` | `personnel` | Updates facility `location`, `capacity`, or `active` flag (`403`, `404`). |
| `GET /api/facilities/:id/schedule` | Public | Returns `[start, end)` active schedule items via `scheduleIndex.queryWindow`. |
| `GET /api/facilities/:id/tree` | Public | Exports live `FacilityTreeSnapshotView`, operation logs, and `playbackFrames`. |
| `GET /api/facilities/:id/tree/lookup` | Public | Probes `predecessor`, `successor`, `lowerBound`, and conflict for `[start, end)`. |
| `GET /api/schedule/availability` | Public | $O(\log n)$ conflict check (`409 FACILITY_INACTIVE` if inactive). |
| `GET /api/academic-blocks` | Public | Lists academic schedule blocks (optionally filtered by `facilityId`). |
| `POST /api/academic-blocks` | `personnel` | Creates class block and inserts into facility RBT (`409 SCHEDULE_CONFLICT` on overlap). |
| `PATCH /api/academic-blocks/:id` | `personnel` | Edits class block and updates facility RBT (`409 SCHEDULE_CONFLICT` on overlap). |
| `DELETE /api/academic-blocks/:id` | `personnel` | Deletes class block from SQLite and removes from facility RBT. |
| `GET /api/reservations` | Public | Lists reservations with optional `facilityId`, `userId`, and `status` filters. |
| `GET /api/reservations/:id` | Public | Retrieves a single reservation by ID (`404 RESERVATION_NOT_FOUND` if missing). |
| `POST /api/reservations` | Any valid user | Submits a `pending` reservation if facility is active and conflict-free (`409`). |
| `POST /api/reservations/:id/reschedule` | Original non-personnel owner | Creates `pending` replacement linked via `replacesReservationId` (`409 RESCHEDULE_PENDING` if one exists). |
| `PATCH /api/reservations/:id/status` | `personnel` (approve/reject); owner/personnel (cancel) | Approving inserts into RBT (and cancels replaced booking); cancelling `confirmed` removes from RBT and auto-cancels pending replacements (`409 SCHEDULE_CONFLICT` / `INVALID_STATUS_TRANSITION`). |

### C. Live Web Application (`frontend/src/`)

The running Vite + TypeScript web application (`http://127.0.0.1:5173`) serves directly as interactive interface documentation (Figs. 5–13), exposing live validation feedback, role-scoped workflows, and Red-Black Tree state:

TABLE IV.  
FRONTEND INTERFACES

| View / Route | Source Module | What the Code Accomplishes & How |
| :--- | :--- | :--- |
| **Role Selection** (`#role-screen`) | `frontend/src/pages/role-selection.ts` | Switches active demonstration user (`student`, `faculty`, `visitor`, `personnel`) via `session.ts` and updates role-scoped navigation. |
| **Dashboard** (`#dashboard`) | `frontend/src/pages/dashboard.ts` | Computes live counts (`Active Facilities`, reservations, pending/approved) and upcoming `Asia/Manila` schedule cards. |
| **Facilities** (`#facilities`) | `frontend/src/pages/facilities.ts` | Lists facilities; allows personnel to create rooms, toggle Active/Inactive, and jump to `Inspect RBT`. |
| **Schedule** (`#schedule`) | `frontend/src/pages/schedule.ts` | Renders Daily and Weekly `Asia/Manila` schedules from `/api/facilities/:id/schedule`; lets personnel add, edit (`#edit-block-dialog`), or remove academic blocks. |
| **Request Reservation** (`#reservation`) | `frontend/src/pages/reservation.ts` | Converts `Asia/Manila` inputs to UTC ms, validates `end > start` and non-blank purpose, runs live `Check availability` probes, and submits `Pending` requests. |
| **Reservations & Approval Queue** (`#reservations`, `#approval-queue`) | `frontend/src/pages/reservations.ts` | Filters by `Only my requests`, facility, and status; supports Cancel, Reschedule (`#reschedule-dialog`), and personnel Approve/Reject with view-scoped status feedback (`#reservations-status` / `#approval-queue-status`). |
| **RBT Visualizer** (`#visualizer`) | `frontend/src/pages/visualizer.ts` | Renders the live per-facility `RedBlackTree` as an SVG with red/black nodes, L/R branch badges, `NIL` sentinel toggle, node inspector, step-by-step rotation/recolor playback, and conflict probe. |

Figs. 5–11 show the seven operational interfaces, including the Approval Queue reporting a `409 SCHEDULE_CONFLICT` error (Fig. 11). Figs. 12–13 show the live Red-Black Tree visualizer during an active conflict probe (root `ACAD #2 · B`, Fig. 12) and intermediate step-by-step rebalancing playback (`Recolor nodes · Step 3 of 4` after inserting `reservation:3` under `academic:5`, Fig. 13).

![Fig. 5](screenshots/01-role-selection.png)

*Fig. 5. Role Selection.*

![Fig. 6](screenshots/02-dashboard.png)

*Fig. 6. Personnel Dashboard showing Active Facilities count (`4`).*

![Fig. 7](screenshots/03-facilities.png)

*Fig. 7. Facilities Management.*

![Fig. 8](screenshots/04-schedule.png)

*Fig. 8. Weekly Facility Schedule.*

![Fig. 9](screenshots/05-request-reservation.png)

*Fig. 9. Request Reservation & Availability Probe.*

![Fig. 10](screenshots/06-reservations.png)

*Fig. 10. Reservations History.*

![Fig. 11](screenshots/07-approval-queue-conflict.png)

*Fig. 11. Approval Queue (`409` Conflict Error).*

![Fig. 12](screenshots/08-rbt-visualizer-probe.png)

*Fig. 12. Active Conflict Probe & Node Inspector showing full tree with root `ACAD #2 · B`, selected `RES #1 · R`, and successor `ACAD #4 · B`.*

![Fig. 13](screenshots/09-rbt-visualizer-playback.png)

*Fig. 13. Step-by-Step Rebalancing Playback (`Recolor nodes · Step 3 of 4`) after inserting `reservation:3` as right child of red `academic:5`, recoloring `academic:5` and uncle `reservation:1` black and grandparent `academic:4` red under root `ACAD #2 · B`.*

### D. Local Run Commands, Verification, and Scope

**Setup & Run (Node.js 24 LTS or newer [10]; PowerShell from `source-code/`):**

```powershell
npm.cmd ci
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm.cmd --prefix backend run db:seed
npm.cmd --prefix backend run dev
npm.cmd --prefix frontend run dev
```

*(Run the last two `dev` commands in separate PowerShell windows: the backend listens on `http://127.0.0.1:3001` and the frontend on `http://127.0.0.1:5173`. Complete runnable source code is packaged in `source-code/`.)*

**Verification Summary:**
- `npm.cmd test`: **24/24 passed** (`src/structures/red-black-tree.test.ts`, including the 6,000-op randomized reference check running `verifyInvariants()` across seeded insertions/deletions, rotations, deletions, playback frames, and no-op `lastFrames` clearing regressions).
- `npm.cmd --prefix backend test`: **8/8 passed** (`backend/src/backend.test.ts`, covering migrations `v0`/`v1` → `v3`, role checks, conflicts, adjacency, rescheduling, academic blocks, pre-deletion playback hydration, and post-rollback tree recovery).
- `npm.cmd exec -- tsc --noEmit`, `npm.cmd --prefix backend run typecheck`, `db:init`, `db:verify`, `db:seed`, and `npm.cmd --prefix frontend run build` (`21` modules) all exited `0`.
- **Live Browser Walkthrough (`http://127.0.0.1:5173`):** Verified role switching, reservation submission, competing overlapping pending requests, visible `409` conflict error in `#approval-queue-status`, RBT neighbor probing, step-by-step rebalancing playback, and SQLite persistence.

**Scope Boundaries:**
1. Authentication uses a demonstration role switcher rather than passwords or JWTs.
2. `POST /api/reservations/:id/reschedule` permits submitting a pending reschedule proposal and defers the active-schedule conflict check until Personnel approval (`409 SCHEDULE_CONFLICT` on approve).
3. In-memory per-facility Red-Black Trees assume a single Node.js backend process writing to SQLite; multi-process clustering or external database writes would diverge from the in-memory index.

---

## III. CONCLUSION

The Red-Black Tree provides ordered scheduling and logarithmic core conflict checks under the non-overlap invariant. The reported tests demonstrate the implemented reservation workflows, tree operations, and persistence behavior. Live playback adds overhead beyond the core algorithm, and the current system remains a single-process demonstration rather than a production authentication system.

## REFERENCES

[1] R. Sedgewick and K. Wayne, *Algorithms*, 4th ed. Boston, MA, USA: Addison-Wesley Professional, 2011.

[2] G. M. Adelson-Velsky and E. M. Landis, "An algorithm for the organization of information," *Soviet Math. Dokl.*, vol. 3, pp. 1259–1263, 1962.

[3] T. H. Cormen, C. E. Leiserson, R. L. Rivest, and C. Stein, *Introduction to Algorithms*, 4th ed. Cambridge, MA, USA: MIT Press, 2022, ch. 13.

[4] L. J. Guibas and R. Sedgewick, "A dichromatic framework for balanced trees," in *Proc. 19th Annu. Symp. Found. Comput. Sci. (FOCS)*, Ann Arbor, MI, USA, 1978, pp. 8–21, doi: 10.1109/SFCS.1978.3.

[5] Microsoft, "TypeScript handbook," Microsoft Docs. Accessed: Dec. 2026. [Online]. Available: https://www.typescriptlang.org/docs/

[6] VoidZero Inc., "Vite guide," Vite Documentation. Accessed: Dec. 2026. [Online]. Available: https://vite.dev/guide/

[7] OpenJS Foundation, "Express 5.x API reference," Express Documentation. Accessed: Dec. 2026. [Online]. Available: https://expressjs.com/

[8] SQLite Consortium, "SQLite documentation (STRICT tables, PRAGMA foreign_keys, user_version)," SQLite. Accessed: Dec. 2026. [Online]. Available: https://www.sqlite.org/docs.html

[9] J. Wise, "better-sqlite3 API documentation," GitHub. Accessed: Dec. 2026. [Online]. Available: https://github.com/WiseLibs/better-sqlite3

[10] OpenJS Foundation, "Node.js v24 documentation," Node.js. Accessed: Dec. 2026. [Online]. Available: https://nodejs.org/docs/

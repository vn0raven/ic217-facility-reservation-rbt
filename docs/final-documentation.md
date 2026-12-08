# Campus Facility Reservation and Scheduling Management System Using Red-Black Tree

**Course:** IC 217 – Data Structures (Learning Evidence 1: Project 1)  
**Institution:** University of Southeastern Philippines – College of Information and Computing  
**Instructor:** Vera Kim S. Tequin  
**Team:** Bon (Data Structures & Algorithms) · Rai (Backend & SQLite) · Sean (Frontend & Visualizer)  
**Date:** December 2026

---

## PART I: Problem Identification, Analysis, and Evaluation

### 1.1 Case Study Problem Statement

Shared academic spaces at the University of Southeastern Philippines – College of Information and Computing (USeP–CIC)—including lecture rooms, programming laboratories, networking laboratories, conference rooms, and audio-visual rooms—are requested concurrently by **Students**, **Faculty**, **Visitors**, and **Department Personnel**. Managing these facilities without an ordered interval index creates four interconnected problems:

1. **Competing Requests and Double-Booking:** Multiple users can submit pending reservations for overlapping time windows in the same facility. Approving one request must immediately prevent any conflicting pending request from also being approved, while still permitting back-to-back bookings.
2. **Unified Timeline Across Heterogeneous Sources:** A room's occupied schedule combines **approved reservations** (`reservations` with `status = 'confirmed'`) and **academic class schedule blocks** (`academic_schedule_blocks`). Because both originate from separate database tables, they can share identical timestamps or numeric IDs.
3. **Dynamic Mutations (Cancellation and Rescheduling):** Approved bookings may be cancelled—immediately freeing the slot for rebooking—or rescheduled (`replacesReservationId`), including self-overlapping shifts (e.g., shifting `10:00–12:00` to `11:00–13:00` without colliding with the original booking being replaced).
4. **Chronological Retrieval:** Users and personnel require fast `[start, end)` availability probes as well as ordered daily and weekly `Asia/Manila` schedule views without scanning unrelated facilities or dates.

### 1.2 Formal Invariants and Scheduling Analysis

The solution enforces three structural invariants that reduce conflict checking from a linear scan to two tree neighbor lookups:

1. **Half-Open Intervals `[start, end)`:** All timestamps are stored as canonical UTC epoch milliseconds with `end > start`. Half-open semantics allow adjacent bookings (such as `[08:00, 10:00)` and `[10:00, 12:00)`) because touching endpoints (`previous.end === next.start`) do not overlap.
2. **Pending-Outside-Tree Rule:** Pending, rejected, and cancelled reservations stay in SQLite (`reservations`) and never enter the active scheduling tree. Only confirmed reservations and academic schedule blocks are indexed, maintaining a strict **per-facility non-overlap invariant**.
3. **$O(\log n)$ Two-Neighbor Conflict Check:** Because active intervals in a facility's tree are strictly non-overlapping and sorted by `ScheduleKey` (`{ start, id }`), testing any candidate `[start, end)` reduces to checking at most two neighbors around `probe = { start, id: "" }`:
   - `previous = tree.predecessor(probe)` — if `previous.value.end > start`, the intervals overlap.
   - `next = tree.successor(probe)` — because `""` sorts before `"academic:<id>"` and `"reservation:<id>"`, `successor(probe)` returns the first interval starting at or after `start`; if `next.value.start < end`, the intervals overlap.

### 1.3 Comparative Evaluation of Non-Linear Data Structures

| Data Structure | Search / Insert / Delete (Worst-Case) | Ordered Range `[start, end)` | Predecessor / Successor | Rebalancing Cost | Suitability for Per-Facility Scheduling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Unbalanced BST** | $O(n)$ | $O(n)$ | $O(n)$ | None | Poor. Chronological class/reservation insertions degenerate into a linked list of height $n$ (Sedgewick & Wayne, 2011). |
| **AVL Tree** | $O(\log n)$ | $O(\log n + k)$ | $O(\log n)$ | Strict balance ($\|BF\| \le 1$); up to $O(\log n)$ rotations on delete | Good, heavier on updates. Tighter worst-case height ($\approx 1.44\log_2(n + 2)$) (Adelson-Velsky & Landis, 1962), but more rotations on frequent cancellations/reschedules. |
| **Splay Tree** | $O(n)$ single op; $O(\log n)$ amortized | $O(n)$ single op | $O(n)$ single op | Mutates tree on every read | Weak for read APIs. Read-only probes mutate structure, complicating snapshots and lacking strict $O(\log n)$ worst-case latency (Sedgewick & Wayne, 2011). |
| **B-Tree** | $O(\log n)$ | $O(\log n + k)$ | $O(\log n)$ | Multi-key node splits/merges | Disk-oriented. SQLite uses B-Trees on disk; in-memory multi-key splitting adds complexity over binary rotations (Cormen et al., 2022). |
| **Binary Heap** | Search $O(n)$; Insert/Pop $O(\log n)$ | $O(n \log n)$ / $O(n)$ | $O(n)$ | $O(\log n)$ heapify | Unsuitable. Exposes only the global min/max, not arbitrary predecessor, successor, or `[start, end)` range queries (Sedgewick & Wayne, 2011). |
| **Red-Black Tree (Selected)** | $O(\log n)$ guaranteed | $O(\log n + k)$ | $O(\log n)$ guaranteed | $\le 2$ rotations on insert, $\le 3$ on delete + $O(\log n)$ recolor | **Optimal.** Guarantees $O(\log n)$ worst-case height ($h \le 2\log_2(n + 1)$) under sorted inserts, pure reads, and bounded rotations (Cormen et al., 2022). |

**Justification and Trade-Offs:** A Red-Black Tree—formulated under the dichromatic balanced-tree framework (Guibas & Sedgewick, 1978) and standardized in Cormen et al. (2022)—is selected because facility schedules are frequently inserted chronologically (where an unbalanced BST degrades to $O(n)$), read probes (`findConflict`, `queryWindow`, `inspectProbe`) remain side-effect-free (unlike a Splay Tree), and interval conflict detection requires $O(\log n)$ predecessor/successor lookups and ordered `rangeFrom` iteration (which a Binary Heap cannot support). Compared to an AVL Tree (Adelson-Velsky & Landis, 1962), a Red-Black Tree trades a small constant factor in maximum height (illustrated in **Fig. 1**) for $O(1)$ bounded structural rotations per mutation ($\le 2$ on insert, $\le 3$ on delete) (Cormen et al., 2022). (No synthetic runtime benchmark against BST/AVL was executed; **Fig. 1** is derived from analytical worst-case height bounds.)

![Fig. 1](diagrams/fig1_height_scaling.png)

*Fig. 1. Theoretical worst-case tree height scaling across $n = 1\text{..}100$ active intervals per facility: Unbalanced BST ($h = n$) vs. Red-Black Tree ($2\log_2(n+1)$), AVL Tree ($\approx 1.44\log_2(n+2)$), and ideal complete BST ($\lfloor\log_2 n\rfloor + 1$).*

---

## PART II: Code and System Documentation

### 2.1 Core Data Structure (`src/structures/red-black-tree.ts`)

`RedBlackTree<K, V>` is a self-contained, domain-agnostic generic class implemented in TypeScript (Microsoft, n.d.) with zero Express, SQLite, or DOM dependencies. It enforces the five Red-Black invariants (Cormen et al., 2022): every node is red or black; the root is black; every `NIL` leaf is black; red nodes have black children; and all root-to-`NIL` paths share equal black-height.

**Sentinel and Key Design:** All missing children and the root's parent point to a single shared black sentinel (`private readonly nil`). Keys are ordered by a caller-supplied comparator (`compareScheduleKeys`, sorting by finite UTC `start` ms then namespaced `id`), and inserted keys/entries are frozen with `Object.freeze` to prevent in-place mutation.

**Insertion (`insert`, `fixInsertion`):** Inserts the new entry as a red leaf and restores invariants upward via three cases (Cormen et al., 2022): (1) red uncle → recolor parent and uncle black and grandparent red; (2) black uncle with bent path (LR/RL) → rotate around parent to align; (3) black uncle with straight path (LL/RR) → recolor parent/grandparent and rotate around grandparent, then enforce a black root. Duplicate keys (`order === 0`) return `false`, clear `lastFrames`, and preserve the existing entry. **Fig. 2** illustrates Case 2 and Case 3 rebalancing for a Left-Right (LR) violation.

![Fig. 2](diagrams/fig2_rbt_insert_lr.png)

*Fig. 2. Red-Black Tree insertion rebalancing for a Left-Right (LR) violation: (a) red-red violation, (b) left rotation around P1, and (c) recoloring + right rotation around G.*

**Search and Scheduling Queries:** `search(key)` performs an $O(\log n)$ iterative BST lookup. `predecessor(key)`, `successor(key)`, and `lowerBound(key)` share a single $O(\log n)$ `neighbor(key, side, inclusive)` helper. `inOrder()` yields all entries in sorted order, while `rangeFrom(lower)` skips subtrees below `lower` in $O(\log n)$ and stops early when `queryWindow` reaches `windowEnd` ($O(\log n + k)$). **Fig. 3** shows how `predecessor(probe)` and `successor(probe)` distinguish adjacent slots from overlapping conflicts.

![Fig. 3](diagrams/fig3_interval_conflict.png)

*Fig. 3. Half-open `[start, end)` interval conflict detection via `predecessor(probe)` and `successor(probe)`: adjacent `[10:00, 12:00)` is allowed while overlapping `[11:00, 13:30)` triggers `409 CONFLICT`.*

**Deletion (`delete`, `fixDeletion`):** Handles 0-child and 1-child removals via `transplant`, and 2-child removals by replacing with the in-order successor (leftmost node of the right subtree). Missing keys return `false` and clear `lastFrames`. When a black node is removed, `fixDeletion` resolves the four sibling cases (red sibling rotation, black sibling with two black children propagation, near-red/far-black rotation, and far-red terminal rotation) (Cormen et al., 2022) and resets `nil.parent = this.nil`.

**Verification and Playback:** `verifyInvariants()` audits `nil` integrity, black root, parent back-links, key bounds, red-red rules, equal black-heights, cycle freedom (visited `Set`), and node count. `exportSnapshot()` emits a frozen level-order `TreeSnapshot<K, V>`, while `getLastOperationSteps()` and `getLastOperationFrames()` (when `captureFrames: true`) expose step-by-step rotation/recolor traces for the UI visualizer.

**Asymptotic Complexity by Execution Mode:** The table below distinguishes the core data-structure algorithm from the implemented step-logging, visualizer-playback (`captureFrames: true`), and backend indexing paths:

| Scope / Operation | Worst-Case Time | Auxiliary Working Space | Retained Space / Notes |
| :--- | :--- | :--- | :--- |
| **`size`** | $O(1)$ | $O(1)$ | `height` in `TreeSnapshot` counts nodes (`0` empty, `maxDepth + 1` otherwise). |
| **Core RBT (`search`, `predecessor`, `successor`, `lowerBound`)** | $O(\log n)$ | $O(1)$ | Returns `undefined` when no qualifying entry exists. |
| **Core RBT mutations (pointer/color updates)** | $O(\log n)$ | $O(1)$ | $\le 2$ rotations on insert, $\le 3$ on delete (Cormen et al., 2022). |
| **Implemented `insert` / `delete` (`captureFrames: false`)** | $O(\log n)$ | $O(\log n)$ (`steps: string[]`) | Retains up to $O(\log n)$ step strings in `lastSteps`. |
| **Instrumented `insert` / `delete` (`captureFrames: true`)** | $O(n \log n)$ | $O(n)$ per `exportSnapshot()` | Up to $O(\log n)$ fixup steps $\times O(n)$ snapshot; retains $O(n \log n)$ in `lastFrames`. |
| **`rangeFrom(lower)` ($k$ yielded items)** | $O(\log n + k)$ | $O(\log n)$ explicit stack | Early stop when `entry.key.start >= windowEnd`. |
| **`inOrder()`** | $O(n)$ | $O(\log n)$ explicit stack | Full ascending traversal. |
| **`exportSnapshot()` / `verifyInvariants()`** | $O(n)$ | $O(n)$ (BFS queue / visited `Set`) | `verifyInvariants()` runs after every backend write. |
| **Backend `schedule-index.ts` write (`insertRecord` / `removeRecord`)** | $O(n \log n)$ | $O(n)$ | Enables `captureFrames: true` for live visualizer playback + `verifyInvariants()`; retains up to 20 operation logs per facility. |

### 2.2 Backend, Persistence, and API (`backend/src/`)

**Fig. 4** illustrates the end-to-end architecture connecting the Vite + TypeScript client (Vite, n.d.), Express 5 REST API (Express, n.d.), SQLite persistence via `better-sqlite3` (SQLite Consortium, n.d.; Wise, n.d.), and per-facility Red-Black Trees.

![Fig. 4](diagrams/fig4_system_architecture.png)

*Fig. 4. High-level system architecture linking the Vite 7/TypeScript client, Express 5 REST API, SQLite (schema v3), and per-facility Red-Black Trees.*

**Schedule Index (`backend/src/schedule-index.ts`):** Maintains `Map<number, RedBlackTree<ScheduleKey, ScheduledRecord>>` with one tree per facility. On startup, `rebuildAll()` loads all confirmed reservations and `academic_schedule_blocks` from SQLite with `captureFrames: false` (avoiding $O(n^2)$ startup snapshot overhead), verifies non-overlap and `verifyInvariants()`, and then enables `captureFrames: true` for live UI playback. `findConflict(facilityId, start, end, ignore)` performs $O(\log n)$ neighbor checks (using `queryWindow` in $O(\log n + k)$ when `ignore` is supplied for in-place academic edits or same-facility reschedules). `ScheduledRecord` stores `title` for academic blocks so pre-deletion playback frames still hydrate cleanly even after a block row is deleted from SQLite.

**SQLite Persistence (`backend/src/db.ts`, `backend/src/repositories.ts`):** Uses SQLite `STRICT` tables with `PRAGMA foreign_keys = ON` (SQLite Consortium, n.d.) and transactional migrations from `user_version` `0`, `1`, or `2` to **`3`** across four tables:
- `users` (`id`, `name`, `email` unique nocase, `role` in `student | faculty | visitor | personnel`, `department`)
- `facilities` (`id`, `name` unique nocase, `location`, `capacity >= 1`, `active` in `0 | 1`)
- `reservations` (`id`, `user_id`, `facility_id`, `purpose` 1–250 chars, `start_ms`, `end_ms > start_ms`, `status` in `pending | confirmed | rejected | cancelled`, `replaces_reservation_id`, `created_at_ms`)
- `academic_schedule_blocks` (`id`, `facility_id`, `title`, `start_ms`, `end_ms > start_ms`)

**Transaction & Rollback Safety (`backend/src/app.ts`):** Mutations execute inside `runScheduleTransaction`. If an in-memory tree operation throws an unexpected error, the exception propagates out of `repositories.runInTransaction(...)` so SQLite rolls back before `scheduleIndex.rebuildFacility(fid)` reconstructs the tree from persisted state.

| Method & Endpoint | Role Rule | What It Accomplishes |
| :--- | :--- | :--- |
| `GET /api/health`, `/users`, `/facilities`, `/facilities/:id` | Public | Health check and read listings (`shared/types/index.ts` contracts). |
| `POST /api/facilities`, `PATCH /api/facilities/:id` | `personnel` | Creates facility (registers empty RBT after commit) or updates location/capacity/active (`403`, `409 FACILITY_EXISTS`). |
| `GET /api/facilities/:id/schedule` | Public | Returns `[start, end)` items via `scheduleIndex.queryWindow`. |
| `GET /api/facilities/:id/tree`, `/tree/lookup` | Public | Exports live `FacilityTreeSnapshotView` + `playbackFrames`, or probes `predecessor`/`successor`/`lowerBound`/conflict. |
| `GET /api/schedule/availability` | Public | $O(\log n)$ conflict check (`409 FACILITY_INACTIVE` if inactive). |
| `GET/POST/PATCH/DELETE /api/academic-blocks` | `personnel` (writes) | Manages class blocks and updates facility RBT (`409 SCHEDULE_CONFLICT` on overlap). |
| `GET /api/reservations`, `GET /api/reservations/:id`, `POST /api/reservations` | Any valid user (`POST`) | Lists reservations, retrieves a single reservation by ID (`404` if missing), or submits a pending reservation if active & conflict-free (`409 SCHEDULE_CONFLICT` / `FACILITY_INACTIVE`). |
| `POST /api/reservations/:id/reschedule` | Original non-personnel owner | Creates pending replacement linked via `replacesReservationId` (`409 RESCHEDULE_PENDING` if one already exists). |
| `PATCH /api/reservations/:id/status` | `personnel` (approve/reject); owner/personnel (cancel) | Approving inserts into RBT (and cancels replaced booking); cancelling confirmed removes from RBT (`409 SCHEDULE_CONFLICT` / `INVALID_STATUS_TRANSITION`). |

### 2.3 Live Web Application as Interface Documentation (`frontend/src/`)

The running Vite + TypeScript web application (`http://127.0.0.1:5173`) serves directly as interactive interface documentation (**Fig. 5** and **Fig. 6**), exposing live validation feedback, role-scoped workflows, and Red-Black Tree state:

| View / Route | Source Module | What the Code Accomplishes & How |
| :--- | :--- | :--- |
| **Role Selection** (`#role-screen`) | `frontend/src/pages/role-selection.ts` | Switches active demonstration user (`student`, `faculty`, `visitor`, `personnel`) via `session.ts` and updates role-scoped navigation. |
| **Dashboard** (`#dashboard`) | `frontend/src/pages/dashboard.ts` | Computes live counts (active facilities, reservations, pending/approved) and upcoming `Asia/Manila` schedule cards. |
| **Facilities** (`#facilities`) | `frontend/src/pages/facilities.ts` | Lists facilities; allows personnel to create rooms, toggle Active/Inactive, and jump to `Inspect RBT`. |
| **Schedule** (`#schedule`) | `frontend/src/pages/schedule.ts` | Renders Daily and Weekly `Asia/Manila` schedules from `/api/facilities/:id/schedule`; lets personnel add, edit (`#edit-block-dialog`), or remove academic blocks. |
| **Request Reservation** (`#reservation`) | `frontend/src/pages/reservation.ts` | Converts `Asia/Manila` inputs to UTC ms, validates `end > start` and non-blank purpose, runs live `Check availability` probes, and submits `Pending` requests. |
| **Reservations & Approval Queue** (`#reservations`, `#approval-queue`) | `frontend/src/pages/reservations.ts` | Filters by `Only my requests`, facility, and status; supports Cancel, Reschedule (`#reschedule-dialog`), and personnel Approve/Reject with view-scoped status feedback (`#reservations-status` / `#approval-queue-status`). |
| **RBT Visualizer** (`#visualizer`) | `frontend/src/pages/visualizer.ts` | Renders the live per-facility `RedBlackTree` as an SVG with red/black nodes, L/R branch badges, `NIL` sentinel toggle, node inspector, step-by-step rotation/recolor playback, and conflict probe. |

**Fig. 5** presents all seven operational interfaces captured from the running application, including the Approval Queue visibly reporting a `409 SCHEDULE_CONFLICT` error in `#approval-queue-status` (**Fig. 5g**). **Fig. 6** demonstrates the live SVG Red-Black Tree Visualizer during an active conflict probe (**Fig. 6a**) and intermediate step-by-step rebalancing playback (**Fig. 6b**).

| ![Fig. 5a](screenshots/01-role-selection.png) | ![Fig. 5b](screenshots/02-dashboard.png) |
| :---: | :---: |
| *(a) Role Selection* | *(b) Personnel Dashboard* |
| ![Fig. 5c](screenshots/03-facilities.png) | ![Fig. 5d](screenshots/04-schedule.png) |
| :---: | :---: |
| *(c) Facilities Management* | *(d) Weekly Facility Schedule* |
| ![Fig. 5e](screenshots/05-request-reservation.png) | ![Fig. 5f](screenshots/06-reservations.png) |
| :---: | :---: |
| *(e) Request Reservation & Availability Probe* | *(f) Reservations History* |
| ![Fig. 5g](screenshots/07-approval-queue-conflict.png) | |
| *(g) Approval Queue (`409` Conflict Error)* | |

*Fig. 5. Live running web interfaces captured from `http://127.0.0.1:5173`: (a) Role Selection, (b) Personnel Dashboard, (c) Facilities Management, (d) Weekly Schedule, (e) Request Reservation, (f) Reservations History, and (g) Approval Queue displaying a visible `409` conflict error.*

| ![Fig. 6a](screenshots/08-rbt-visualizer-probe.png) | ![Fig. 6b](screenshots/09-rbt-visualizer-playback.png) |
| :---: | :---: |
| *(a) Active Conflict Probe & Node Inspector* | *(b) Step-by-Step Rebalancing Playback* |

*Fig. 6. Live SVG Red-Black Tree Visualizer for `IC Lecture Room 101`: (a) active `predecessor` / `successor` / conflict probe with populated node inspector, and (b) intermediate step-by-step insertion playback (`Step 2 of 3`).*

### 2.4 Local Run Commands, Verification, and Scope

**Setup & Run (Node.js 24 LTS or newer, OpenJS Foundation, n.d.; PowerShell from `source-code/`):**

```powershell
npm.cmd ci
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm.cmd --prefix backend run db:seed
npm.cmd --prefix backend run dev
npm.cmd --prefix frontend run dev
```

*(Run the last two `dev` commands in separate PowerShell windows: the backend listens on `http://127.0.0.1:3001` and the frontend on `http://127.0.0.1:5173`.)*

**Verification Summary:**
- `npm.cmd test`: **24/24 passed** (including 6,000-op randomized reference check, rotations, deletions, playback frames, and no-op `lastFrames` clearing regressions).
- `npm.cmd --prefix backend test`: **8/8 passed** (migrations `v0`/`v1` → `v3`, role checks, conflicts, adjacency, rescheduling, academic blocks, pre-deletion playback hydration, and post-rollback tree recovery).
- `npm.cmd exec -- tsc --noEmit`, `npm.cmd --prefix backend run typecheck`, `db:init`, `db:verify`, `db:seed`, and `npm.cmd --prefix frontend run build` (`21` modules) all exited `0`.
- **Live Browser Walkthrough (`http://127.0.0.1:5173`):** Verified role switching, reservation submission, competing overlapping pending requests, visible `409` conflict error in `#approval-queue-status`, RBT neighbor probing, step-by-step playback, and SQLite persistence.

**Scope Boundaries:**
1. Authentication uses a demonstration role switcher rather than passwords or JWTs.
2. `POST /api/reservations/:id/reschedule` permits submitting a pending reschedule proposal and defers the active-schedule conflict check until Personnel approval (`409 SCHEDULE_CONFLICT` on approve).

---

## References

Adelson-Velsky, G. M., & Landis, E. M. (1962). An algorithm for the organization of information. *Soviet Mathematics Doklady*, *3*, 1259–1263.

Cormen, T. H., Leiserson, C. E., Rivest, R. L., & Stein, C. (2022). *Introduction to algorithms* (4th ed., Chapter 13: Red-Black Trees). MIT Press.

Express. (n.d.). *Express 5.x API reference*. OpenJS Foundation. https://expressjs.com/

Guibas, L. J., & Sedgewick, R. (1978). A dichromatic framework for balanced trees. In *Proceedings of the 19th Annual Symposium on Foundations of Computer Science (FOCS)* (pp. 8–21). IEEE. https://doi.org/10.1109/SFCS.1978.3

Microsoft. (n.d.). *TypeScript handbook*. https://www.typescriptlang.org/docs/

OpenJS Foundation. (n.d.). *Node.js v24 documentation*. https://nodejs.org/docs/

Sedgewick, R., & Wayne, K. (2011). *Algorithms* (4th ed.). Addison-Wesley Professional.

SQLite Consortium. (n.d.). *SQLite documentation (STRICT tables, PRAGMA foreign_keys, user_version)*. https://www.sqlite.org/docs.html

Vite. (n.d.). *Vite guide*. VoidZero Inc. https://vite.dev/guide/

Wise, J. (n.d.). *better-sqlite3 API documentation*. GitHub. https://github.com/WiseLibs/better-sqlite3

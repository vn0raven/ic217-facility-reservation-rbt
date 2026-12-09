# Campus Facility Reservation and Scheduling Management System Using Red-Black Tree

Vhon Raven Dingal (Data Structures & Algorithms), Raicin Caleb D. Candralo (Backend & SQLite), and Sean Nicolas S. Abalayan (Frontend & Visualizer)  
University of Southeastern Philippines – College of Information and Computing  
IC 217 – Data Structures | Learning Evidence 1: Project 1  
Instructor: Vera Kim S. Tequin | December 2026

**Abstract—** This project builds a campus facility reservation and scheduling system that keeps one red-black tree per room. A red-black tree is a binary search tree that keeps itself roughly balanced by coloring nodes red or black and fixing violations. Each room's tree holds confirmed bookings and academic class schedules, checks new requests for time overlaps, and updates when bookings are cancelled or rescheduled. The system runs as a TypeScript web app backed by an Express server and a SQLite database. Verification covers 24 core data-structure tests and 8 backend tests, all passing, plus a live tree visualizer that displays neighbor lookups and rebalancing steps.

**Index Terms—** Red-Black Tree, facility reservation, scheduling, interval conflict, SQLite.

---

## I. The Scheduling Problem and Why a Red-Black Tree Was Chosen

### A. How Room Booking Works in Everyday Terms

Shared rooms at the University of Southeastern Philippines – College of Information and Computing (USeP–CIC) include lecture rooms, programming labs, networking labs, conference rooms, and an audio-visual room. Students, faculty, visitors, and department personnel all request these rooms. A room's schedule combines two separate lists: approved reservations and fixed academic class blocks.

Follow one concrete booking from start to finish. Suppose student Maria Santos submits a request for `IC Lecture Room 101` on Dec 9, 2026, from `09:00` to `11:00` for a study group. While waiting for review, her request has status `pending` and stays only in the database. It does not block the room yet, so another requester can still submit a competing request for the same day.

Next, faculty member Prof. Marco Reyes submits a request for `IC Lecture Room 101` on Dec 9, 2026, from `10:00` to `12:00`. Department personnel member Elena Cruz reviews both requests in the Approval Queue. She approves Maria Santos's `09:00–11:00` request first, which changes its status to `confirmed` (shown as `Approved` in the interface) and adds it to the room's active schedule. When Elena Cruz tries to approve Prof. Marco Reyes's `10:00–12:00` request, the system rejects the approval with an overlap error because `10:00–11:00` is already taken.

Back-to-back bookings are still allowed. A half-open interval is a time range written `[start, end)` that includes its start time but not its end time, so a booking from `08:00` to `10:00` leaves `10:00` free for a booking from `10:00` to `12:00`. Because touching endpoints do not overlap, the system allows adjacent bookings while blocking any shared minutes.

Rooms also change dynamically. A confirmed booking can be cancelled, which immediately frees its slot for someone else. A requester can also propose a reschedule that replaces an existing confirmed booking, even if the new time overlaps the old one (for example, shifting `10:00–12:00` to `11:00–13:00`).

### B. Rules That Keep Conflict Checks Fast

The program enforces two simple rules on each room's active schedule:

1. **Pending requests stay outside the tree.** Only confirmed reservations and academic class blocks are stored in a room's tree. Pending, rejected, and cancelled bookings remain in the database only.
2. **Active bookings in a room never overlap.** Because every entry in a room's tree is non-overlapping and sorted by start time, checking a new time range `[start, end)` only requires looking at two nearby entries: the booking that starts just before `start` and the first booking that starts at or after `start`.

In Big-O terms, `O(log n)` describes a search whose work grows slowly as more bookings are added. Checking those two nearby entries in a balanced binary search tree takes `O(log n)` time instead of scanning every booking in the room.

### C. Why a Red-Black Tree Was Selected

Many class blocks and reservations are entered in chronological order. In a plain, unbalanced binary search tree, sorted inserts create a single long chain of height `n`, making every search slow. The team compared six non-linear data structures for per-room scheduling (Table I).

TABLE I.  
COMPARISON OF DATA STRUCTURES FOR PER-FACILITY SCHEDULING

| Data Structure | Search / Insert / Delete | Ordered Range | Neighbor Lookup | Rebalancing Behavior | Fit for Per-Room Scheduling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Unbalanced BST** | `O(n)` | `O(n)` | `O(n)` | None | Poor. Chronological inserts degrade into a linked list of height `n` [1]. |
| **AVL Tree** | `O(log n)` | `O(log n + k)` | `O(log n)` | Strict height balance; up to `O(log n)` rotations on delete | Good, heavier on deletes. Slightly shorter maximum height [2], but more rotations during frequent cancellations. |
| **Splay Tree** | `O(n)` single; `O(log n)` amortized | `O(n)` single | `O(n)` single | Restructures tree on every read | Weak for read queries. Reading the schedule mutates the tree, complicating snapshots and worst-case latency [1]. |
| **B-Tree** | `O(log n)` | `O(log n + k)` | `O(log n)` | Multi-key node splits and merges | Built for disk storage. SQLite uses B-Trees on disk; binary rotations are simpler in memory [3]. |
| **Binary Heap** | Search `O(n)`; Insert/Pop `O(log n)` | `O(n log n)` / `O(n)` | `O(n)` | `O(log n)` heapify | Unsuitable. Only exposes the single minimum or maximum item, not arbitrary neighbors or date ranges [1]. |
| **Red-Black Tree (Selected)** | `O(log n)` guaranteed | `O(log n + k)` | `O(log n)` guaranteed | At most 2 insert rotations, 3 delete rotations, plus `O(log n)` recolors | Selected (balanced reads and writes). Keeps height bounded under sorted inserts, leaves reads side-effect-free, and limits rotations [3]. |

A red-black tree [3], [4] fits this problem for three reasons. First, chronological inserts never degenerate into a chain. Second, read checks never modify the tree, unlike a splay tree. Third, compared with an AVL tree [2], a red-black tree accepts a small constant increase in maximum height (Fig. 1) in exchange for at most 2 rotations on insert and 3 rotations on delete [3].

Two other designs were considered. An augmented interval tree [3] stores a subtree maximum end time on every node so it can index overlapping intervals; because this system forbids overlapping active bookings in the same room, that extra field is unnecessary. SQLite already uses on-disk B-Trees [8], but keeping an in-memory red-black tree per room avoids disk reads on availability probes, powers the step-by-step tree visualizer, and satisfies the IC 217 non-linear data-structure requirement. No runtime benchmark against BST or AVL was executed; Fig. 1 compares theoretical worst-case heights only.

![Fig. 1](diagrams/fig1_height_scaling.png)

*Fig. 1. Theoretical comparison of worst-case tree height across `n = 1..100` active bookings per room: unbalanced BST (`h = n`), red-black tree (`min(n, 2 log₂(n + 1))`), AVL tree (`min(n, 1.4404 log₂(n + 2) - 0.328)`), and ideal complete BST (`⌊log₂ n⌋ + 1`).*

---

## II. How the Red-Black Tree Works in This System

### A. Colors, Sentinels, and Keys

Every node in a room's red-black tree stores a booking key `{ start, id }` and a color (`RED` or `BLACK`). Missing child pointers point to a single shared black placeholder node called a `NIL` leaf. A valid red-black tree obeys five rules [3]:

1. Every node is either red or black.
2. The root node is black.
3. Every `NIL` leaf is black.
4. A red node cannot have a red child.
5. Every path from a node down to a `NIL` leaf passes through the same number of black nodes (its black-height).

Because confirmed reservations and academic blocks come from separate database tables, their numeric IDs can match. Each key prefixes its ID as `"reservation:<id>"` or `"academic:<id>"` so keys from both tables stay distinct. Keys are sorted by UTC start time in milliseconds, then by this prefixed ID.

### B. Insertion, Recoloring, and Rotation (With One Concrete Example)

When a new booking is inserted, the tree places it as a red leaf just like a standard binary search tree. If its parent is black, all five rules still hold and nothing else changes. If its parent is red, Rule 4 (no red-red parent-child pair) is broken, and the tree fixes it using two operations:

- **Recoloring** flips node colors without moving links, such as turning a red parent and red uncle black and their black grandparent red.
- **Rotation** shifts a parent and child up or down to straighten a bent path while keeping left-to-right key order intact (Fig. 2).

![Fig. 2](diagrams/fig2_rbt_insert_lr.png)

*Fig. 2. Left-right insertion rebalancing with black `NIL` sentinels preserving equal black-height (`bh = 1`): (a) red-red violation, (b) left rotation around `P1`, and (c) recoloring and right rotation around `G`.*

To see a live fixup from the running application, start with the 5-node tree for `IC Lecture Room 101` after approving Maria Santos's booking (`reservation:1`, Dec 9 `09:00`). Every root-to-`NIL` path has 2 internal black nodes (black-height = 2). Now approve a new booking `reservation:3` for Dec 12 `08:00–10:00`. Because Dec 12 `08:00` is later than `academic:5` (Dec 11 `13:00`), `reservation:3` is inserted as the red right child of red `academic:5`. Its uncle `reservation:1` is also red, so the program performs Case 1 recoloring (no rotation is needed in this case):

| Node (Start Time) | Before Insert (`size = 5`) | After Insert + Recolor (`size = 6`) |
| :--- | :--- | :--- |
| `academic:2` (Dec 8, 10:00) | `BLACK` (root; left `academic:1`, right `academic:4`) | `BLACK` (root; left `academic:1`, right `academic:4`) |
| `academic:1` (Dec 7, 08:00) | `BLACK` (children: `NIL`, `NIL`) | `BLACK` (children: `NIL`, `NIL`) |
| `academic:4` (Dec 10, 08:00) | `BLACK` (left `reservation:1`, right `academic:5`) | `RED` (recolored from black; left `reservation:1`, right `academic:5`) |
| `reservation:1` (Dec 9, 09:00) | `RED` (children: `NIL`, `NIL`) | `BLACK` (uncle recolored from red; children: `NIL`, `NIL`) |
| `academic:5` (Dec 11, 13:00) | `RED` (children: `NIL`, `NIL`) | `BLACK` (parent recolored from red; left `NIL`, right `reservation:3`) |
| `reservation:3` (Dec 12, 08:00) | *(not yet inserted)* | `RED` (newly inserted right child of `academic:5`) |

After recoloring, every root-to-`NIL` path still contains 2 internal black nodes, the root remains black, and no red node has a red child. This exact step appears in Fig. 13.

### C. Searching Nearby Bookings and Removing Cancelled Ones

To test whether a requested slot `[start, end)` is free, the program builds a probe key `{ start, id: "" }`. Because an empty string `""` sorts before `"academic:..."` and `"reservation:..."`, the tree finds two neighbors in `O(log n)` time:

1. **Previous booking (`predecessor`):** The latest booking starting strictly before `start`. If its end time is greater than `start`, it overlaps the request.
2. **Next booking (`successor`):** The first booking starting at or after `start`. If its start time is earlier than `end`, it overlaps the request.

If neither neighbor overlaps, the slot is available (Fig. 3). To fetch a daily or weekly schedule window `[windowStart, windowEnd)`, the program first checks `predecessor` for any booking that started before `windowStart` and still extends past it, then walks forward in sorted order until `start >= windowEnd`.

![Fig. 3](diagrams/fig3_interval_conflict.png)

*Fig. 3. Half-open interval conflict check using `predecessor(probe)` and `successor(probe)`: `[10:00, 12:00)` is adjacent and available, while `[11:00, 13:30)` overlaps `reservation:2` and triggers a conflict.*

When a confirmed reservation is cancelled or an academic block is removed, the program deletes that node from the room's tree. If the node has zero or one child, its child replaces it directly. If it has two children, the program replaces it with the earliest booking in its right subtree. When a black node is removed, the tree runs standard deletion fixup (recoloring and at most 3 rotations [3]) so every path keeps the same black-height.

### D. Core Algorithm Cost vs. Visualizer Demo Cost

The core tree operations stay fast, but the live visualizer adds extra work on purpose so students can watch each step. Keeping these two costs separate is necessary:

- **Core conflict check and lookup (`findConflict`, `search`, `predecessor`, `successor`):** Inspects only a single root-to-leaf path in `O(log n)` time and does not draw or copy the tree.
- **Full-tree display (`exportSnapshot`) and invariant audit (`verifyInvariants`):** Visits all `n` nodes in `O(n)` time.
- **Visualizer playback writes (`captureFrames: true`):** When a booking is added or removed while the server is running, the tree saves a full-tree snapshot at each rebalancing step so the web UI can replay it. Saving up to `O(log n)` snapshots of size `O(n)` makes each instrumented write take `O(n log n)` time and `O(n log n)` peak working space. On server startup, bulk loading turns `captureFrames` off to avoid `O(n² log n)` startup work, then turns it back on afterward.

The complete breakdown of time and space bounds by execution mode is in **Appendix A**.

---

## III. System Architecture, Storage, and Running Program

### A. How the Frontend, API, Database, and Trees Connect

The web app runs in the browser using Vite and TypeScript [5], [6] and talks to an Express 5 server [7] through API endpoints. An API endpoint is a URL the program sends a request to. The server exposes 19 API endpoints covering health checks, users, facilities, schedules, tree snapshots, availability probes, academic blocks, and reservations; the complete list is in **Appendix B**.

![Fig. 4](diagrams/fig4_system_architecture.png)

*Fig. 4. System architecture linking the Vite 7/TypeScript client, Express 5 REST API (19 endpoints), SQLite (schema v3), and per-facility red-black trees.*

SQLite stores all durable data on disk in four tables (`users`, `facilities`, `reservations`, and `academic_schedule_blocks`) using `better-sqlite3` [8], [9]. A SQLite transaction is a group of database changes that either all succeed or all undo. Every schedule write runs inside `runScheduleTransaction`. If any unexpected error occurs during the transaction, SQLite undoes the database write and the server rebuilds the affected room's tree from SQLite so memory and disk never disagree.

Cancelling a confirmed reservation removes it from the room's tree and automatically cancels any pending reschedule linked to it. Approving a reschedule whose original booking is no longer confirmed is rejected with a status-transition error. Full table schemas and setup commands are in **Appendix C**.

### B. Live Web Application Walkthrough

The running web application (`http://127.0.0.1:5173`) provides seven views (Figs. 5–13). Users pick a demonstration role on the Role Selection screen (Fig. 5) without passwords. The Dashboard (Fig. 6) summarizes active facilities and upcoming schedules, while Facilities Management (Fig. 7) lists all five rooms (four active, one inactive) and links to each room's tree.

![Fig. 5](screenshots/01-role-selection.png)

*Fig. 5. Role Selection screen for switching between Student, Faculty, Visitor, and Personnel accounts.*

![Fig. 6](screenshots/02-dashboard.png)

*Fig. 6. Personnel Dashboard showing 4 Active Facilities and upcoming campus schedules.*

![Fig. 7](screenshots/03-facilities.png)

*Fig. 7. Facilities Management showing 4 Active rooms and 1 Inactive room (Audio-Visual Room).*

The Schedule view (Fig. 8) displays daily and weekly bookings in `Asia/Manila` time and lets personnel edit or remove academic blocks. Requesters use Request a Facility (Fig. 9) to probe availability before submitting a pending request. Reservations History (Fig. 10) lists approved and pending requests, and the Approval Queue (Fig. 11) shows the conflict error when personnel attempt to approve an overlapping request.

![Fig. 8](screenshots/04-schedule.png)

*Fig. 8. Weekly Facility Schedule for `IC Lecture Room 101` showing four academic blocks.*

![Fig. 9](screenshots/05-request-reservation.png)

*Fig. 9. Request a Facility form showing a live availability probe confirming `09:00–11:00` on Dec 9, 2026 is free.*

![Fig. 10](screenshots/06-reservations.png)

*Fig. 10. Reservations History showing Maria Santos's approved `09:00–11:00` booking and Prof. Marco Reyes's pending `10:00–12:00` request.*

![Fig. 11](screenshots/07-approval-queue-conflict.png)

*Fig. 11. Approval Queue displaying the overlap error when approving Prof. Marco Reyes's `10:00–12:00` request.*

The RBT Visualizer renders the live tree for any selected room. Fig. 12 shows the full 5-node tree for `IC Lecture Room 101` (root `ACAD #2 · B`) with `RES #1 · R` selected in the inspector and an active `10:00–12:00` conflict probe highlighting `RES #1 · R` as the conflicting predecessor and `ACAD #4 · B` as the successor. Fig. 13 shows step-by-step rebalancing playback (`Recolor nodes · Step 3 of 4`) after approving `reservation:3` under red `academic:5`, recoloring `academic:5` and `reservation:1` black and `academic:4` red.

![Fig. 12](screenshots/08-rbt-visualizer-probe.png)

*Fig. 12. Active Conflict Probe and Node Inspector for `IC Lecture Room 101` showing the full tree (root `ACAD #2 · B`), selected node `RES #1 · R`, and successor `ACAD #4 · B`.*

![Fig. 13](screenshots/09-rbt-visualizer-playback.png)

*Fig. 13. Step-by-Step Rebalancing Playback (`Recolor nodes · Step 3 of 4`) after inserting `reservation:3` as right child of red `academic:5`, with operation trace `#7` confirming the recoloring.*

### C. Verification and Scope Limits

Automated tests and builds were run on Node.js [10] from `source-code/`:

- `npm.cmd test`: 24/24 core tree tests passed (`src/structures/red-black-tree.test.ts`), including a 6,000-operation randomized check that verifies all red-black invariants after insertions and deletions.
- `npm.cmd --prefix backend test`: 8/8 backend tests passed (`backend/src/backend.test.ts`), covering database migrations, role rules, overlap conflicts, adjacent bookings, rescheduling, academic blocks, pre-deletion playback hydration, and post-rollback tree recovery.
- TypeScript checks (`tsc --noEmit`, `backend run typecheck`) and the Vite frontend build (`21` modules) all exited `0`.

Three scope boundaries apply to the current build:
1. Login uses a demonstration role switcher instead of passwords or tokens.
2. Submitting a reschedule request (`POST /api/reservations/:id/reschedule`) defers the overlap check until personnel approve it.
3. Because each room's tree lives in Node.js memory, only one backend process may write to the SQLite file at a time.

---

## IV. Conclusion

Keeping one red-black tree per facility gives this system `O(log n)` core conflict checks and ordered schedule queries while preventing sorted inserts from degrading into a chain. SQLite transactions and post-rollback rebuilds keep the database and in-memory trees aligned. Live playback adds `O(n log n)` overhead to writes so users can inspect rebalancing steps, and the application remains a single-process course demonstration rather than a multi-user production deployment.

---

## Appendix A. Time and Space Complexity by Execution Mode

TABLE II.  
TIME AND SPACE COMPLEXITY

| Scope / Operation | Worst-Case Time | Auxiliary Working Space | Retained Space / Notes |
| :--- | :--- | :--- | :--- |
| `size` | `O(1)` | `O(1)` | `height` in `TreeSnapshot` counts nodes (`0` if empty, `maxDepth + 1` otherwise). |
| Core lookups (`search`, `predecessor`, `successor`, `lowerBound`) | `O(log n)` | `O(1)` | Returns `undefined` when no matching entry exists. |
| Core mutations (pointer and color updates only) | `O(log n)` | `O(1)` | At most 2 rotations on insert, 3 on delete [3]. |
| Implemented `insert` / `delete` (`captureFrames: false`) | `O(log n)` | `O(log n)` (`steps: string[]`) | Retains up to `O(log n)` step strings in `lastSteps`. |
| Instrumented `insert` / `delete` (`captureFrames: true`) | `O(n log n)` | `O(n log n)` peak (`O(n)` per frame) | Up to `O(log n)` fixup steps × `O(n)` snapshot; retains `O(n log n)` in `lastFrames`. |
| `rangeFrom(lower)` (`k` yielded items) | `O(log n + k)` | `O(log n)` explicit stack | Stops early when `entry.key.start ≥ windowEnd`. |
| `inOrder()` | `O(n)` | `O(log n)` explicit stack | Full ascending traversal. |
| `exportSnapshot()` / `verifyInvariants()` | `O(n)` | `O(n)` (BFS queue / visited `Set`) | `verifyInvariants()` runs after every backend write. |
| Backend `schedule-index.ts` write (`insertRecord` / `removeRecord`) | `O(n log n)` | `O(n log n)` peak (`O(n)` per frame) | Enables `captureFrames: true` + `verifyInvariants()`; retains up to 20 logs per facility. |

---

## Appendix B. REST API Endpoints (19 Routes)

TABLE III.  
REST API ENDPOINTS (`backend/src/app.ts`)

| Method & Endpoint | Role Rule | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Returns `{ status: "ok" }`. |
| `GET /api/users` | Public | Lists demo users. |
| `GET /api/facilities` | Public | Lists all facilities. |
| `POST /api/facilities` | `personnel` | Creates a facility and registers an empty tree after commit (`403`, `409 FACILITY_EXISTS`). |
| `GET /api/facilities/:id` | Public | Returns one facility (`404` if missing). |
| `PATCH /api/facilities/:id` | `personnel` | Updates `location`, `capacity`, or `active` (`403`, `404`). |
| `GET /api/facilities/:id/schedule` | Public | Returns `[start, end)` active bookings via `queryWindow`. |
| `GET /api/facilities/:id/tree` | Public | Exports live tree snapshot, operation logs, and `playbackFrames`. |
| `GET /api/facilities/:id/tree/lookup` | Public | Probes `predecessor`, `successor`, `lowerBound`, and conflict for `[start, end)`. |
| `GET /api/schedule/availability` | Public | `O(log n)` conflict check (`409 FACILITY_INACTIVE` if inactive). |
| `GET /api/academic-blocks` | Public | Lists academic blocks (optional `facilityId` filter). |
| `POST /api/academic-blocks` | `personnel` | Creates class block and inserts into room tree (`409 SCHEDULE_CONFLICT`). |
| `PATCH /api/academic-blocks/:id` | `personnel` | Edits class block and updates room tree (`409 SCHEDULE_CONFLICT`). |
| `DELETE /api/academic-blocks/:id` | `personnel` | Deletes class block and removes it from room tree. |
| `GET /api/reservations` | Public | Lists reservations with optional `facilityId`, `userId`, `status` filters. |
| `GET /api/reservations/:id` | Public | Returns one reservation (`404` if missing). |
| `POST /api/reservations` | Any valid user | Submits a `pending` reservation if room is active and conflict-free (`409`). |
| `POST /api/reservations/:id/reschedule` | Original non-personnel owner | Creates `pending` replacement linked via `replacesReservationId` (`409 RESCHEDULE_PENDING`). |
| `PATCH /api/reservations/:id/status` | `personnel` (approve/reject); owner/personnel (cancel) | Approving inserts into tree (cancelling replaced booking); cancelling `confirmed` removes from tree and auto-cancels pending replacements. |

---

## Appendix C. Database Schema Summary and Local Setup

**SQLite Schema (v3, `STRICT` tables, `PRAGMA foreign_keys = ON`):**
- `users`: `id`, `name`, `email` (unique nocase), `role ∈ {student, faculty, visitor, personnel}`, `department`.
- `facilities`: `id`, `name` (unique nocase), `location`, `capacity ≥ 1`, `active ∈ {0, 1}`.
- `reservations`: `id`, `user_id`, `facility_id`, `purpose` (1–250 chars), `start_ms`, `end_ms > start_ms`, `status ∈ {pending, confirmed, rejected, cancelled}`, `replaces_reservation_id`, `created_at_ms`.
- `academic_schedule_blocks`: `id`, `facility_id`, `title`, `start_ms`, `end_ms > start_ms`.

**Setup & Run (Node.js 24 LTS or newer [10]; run in PowerShell from `source-code/`):**

```powershell
npm.cmd ci
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm.cmd --prefix backend run db:seed
npm.cmd --prefix backend run dev
npm.cmd --prefix frontend run dev
```

Run the last two commands in separate PowerShell windows. You can then open the frontend at `http://127.0.0.1:5173` while the backend listens on `http://127.0.0.1:3001`.

---

## References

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

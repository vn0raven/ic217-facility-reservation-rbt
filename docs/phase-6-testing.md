# Phase 6 – System Testing and Debugging Report

## 1. Project and Test Environment

- **Project Title:** Campus Facility Reservation and Scheduling Management System Using Red-Black Tree
- **Course:** IC 217 – Data Structures
- **Institution:** University of Southeastern Philippines – College of Information and Computing
- **Team Assignments:**
  - **Bon** — Data structures and algorithms
  - **Rai** — Backend, SQLite, and API integration
  - **Sean** — Frontend and Red-Black Tree visualizer
- **Test Date (Asia/Manila):** December 8, 2026 (PHT, UTC+08:00)
- **Repository:** `ic217-facility-reservation-rbt`
- **Branch:** `main`
- **HEAD Commit:** `b0f319a5c7ed8c204027eb215911ff0e09b4103a`
- **Working-Tree State at Baseline:** Clean (`git status --short` returned empty before testing; `node_modules` installed via `npm.cmd ci` in root, `backend/`, and `frontend/` are gitignored; `docs/phase-6-testing.md` is the only file added to the repository).
- **Runtime Toolchain:** Node.js `v26.13.1`, npm `11.20.0` (Windows PowerShell)
- **Database Isolation:** All `db:init`, `db:verify`, and `db:seed` checks were run against a fresh disposable SQLite file outside the repository via `$env:SQLITE_PATH` (`phase6-disposable.sqlite`). The team's local database path (`backend/data/ic217.sqlite`) was not touched.

---

## 2. Automated Verification Summary

All eight automated verification commands were executed from the repository root.

| # | Command | Scope | Status | Exit Code | Pass / Fail / Skip | Duration | Concrete Evidence / Output |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `npm.cmd test` | Red-Black Tree unit & stress suite (`src/structures/red-black-tree.test.ts`) | **PASS** | `0` | 22 / 0 / 0 | 2367.7 ms (runner: 550.7 ms) | 22/22 tests passed, including 6,000-op randomized reference check |
| 2 | `npm.cmd exec -- tsc --noEmit` | Root & shared TypeScript check | **PASS** | `0` | N/A | 13994.0 ms | Zero TypeScript diagnostics |
| 3 | `npm.cmd --prefix backend run typecheck` | Backend TypeScript check (`tsc`) | **PASS** | `0` | N/A | 10215.9 ms | Zero TypeScript diagnostics |
| 4 | `npm.cmd --prefix backend test` *(sandbox attempt)* | Backend & SQLite integration suite (`backend/src/backend.test.ts`) | **FAIL (Sandbox)** | `1` | 2 / 5 / 0 | 3684.8 ms (runner: 1607.6 ms) | 2 DB-only tests passed; 5 HTTP tests failed with `connect EACCES 127.0.0.1` due to sandbox loopback block |
| 4 (retry) | `npm.cmd --prefix backend test` *(unsandboxed)* | Backend & SQLite integration suite (`backend/src/backend.test.ts`) | **PASS** | `0` | 7 / 0 / 0 | 2590.9 ms (runner: 1302.8 ms) | All 7/7 tests passed (expected `TypeError: The database connection is not open` logged to stderr during intentional 500 `INTERNAL_ERROR` test at `backend/src/backend.test.ts:194`) |
| 5 | `npm.cmd --prefix backend run db:init` | Disposable SQLite initialization (`src/db.ts`) | **PASS** | `0` | N/A | 2000.4 ms | `SQLite initialized at ...\phase6-disposable.sqlite` |
| 6 | `npm.cmd --prefix backend run db:verify` | Disposable SQLite constraint & rollback check (`src/db.ts --verify`) | **PASS** | `0` | N/A | 2024.5 ms | `SQLite initialized, read/write verified (sample rows rolled back)` |
| 7 | `npm.cmd --prefix backend run db:seed` | Disposable SQLite demo seed (`src/db.ts --seed`) | **PASS** | `0` | N/A | 2077.0 ms | `SQLite initialized, demo users, facilities, and academic schedule blocks seeded`; verified `user_version = 3`, `users = 4`, `facilities = 5`, `academic_schedule_blocks = 5`, `reservations = 0` |
| 8 | `npm.cmd --prefix frontend run build` | Frontend typecheck & Vite production bundle (`tsc --noEmit && vite build`) | **PASS** | `0` | N/A | 12832.9 ms (Vite: 717 ms) | 21 modules transformed; emitted `dist/index.html` (20.14 kB), `dist/assets/index-Dhb369GL.css` (44.60 kB), `dist/assets/index-vlfPit-N.js` (55.49 kB) |

**Automated Totals:** 8/8 checks passed on supported execution (29/29 automated test cases passing across `npm.cmd test` [22] and `npm.cmd --prefix backend test` [7]; 0 failed, 0 skipped).

---

## 3. Detailed Test Case Matrix

### A. Red-Black Tree (`src/structures/red-black-tree.ts`, `src/structures/red-black-tree.test.ts`)

| ID | Category | Scenario | Expected Result | Evidence (Automated Test / Manual Check) | Status |
| --- | --- | --- | --- | --- | --- |
| A-01 | Red-Black Tree | Empty tree, single-node insert/search/delete, and duplicate-key rejection | Empty queries return `undefined`/`false`/`[]`; single-node delete restores `size = 0`; duplicate insert returns `false` and preserves original value | `empty tree operations` (`src/structures/red-black-tree.test.ts:18-28`), `insert, find, and delete a single node` (`:30-42`), `orders by timestamp and then ID, rejecting exact duplicate keys` (`:79-91`) | **PASS** |
| A-02 | Red-Black Tree | LL, RR, LR, RL insertion rotations and multi-level red-uncle recoloring | `[3,2,1]` (LL/right), `[1,2,3]` (RR/left), `[3,1,2]` (LR), `[1,3,2]` (RL) and 11-node positive/negative sequences preserve sorted order and `verifyInvariants()` | `balances insertion order ...` (`src/structures/red-black-tree.test.ts:44-49`), `recolors with a red uncle on either side and across multiple levels` (`:51-57`) | **PASS** |
| A-03 | Red-Black Tree | Root deletion, red-leaf, black-leaf, 1-child, 2-child successor, and consecutive deletions | All deletion cases maintain `verifyInvariants()`, accurate `size`, and sorted `inOrder()` across 63-node ascending/descending removals | `deletes a root with one child`..`deletes a node with two children and deeper successor` (`src/structures/red-black-tree.test.ts:59-77`), `rebalances during consecutive deletions from either end of the tree` (`:133-151`) | **PASS** |
| A-04 | Red-Black Tree | `inOrder()`, `predecessor()`, `successor()`, `lowerBound()`, and `rangeFrom()` | Strict neighbor lookups work for present keys, gaps, ties, and boundaries; `rangeFrom` stops early at window end | `neighbors and lower bound handle present keys, gaps, ties, and boundaries` (`src/structures/red-black-tree.test.ts:93-109`), `extracts half-open schedule windows with predecessor and early-stopping rangeFrom` (`:245-278`) | **PASS** |
| A-05 | Red-Black Tree | `ScheduleKey` ordering by timestamp then namespaced ID, plus finite timestamp validation and key freezing | Keys sort by `start` then `id` (`academic:` before `reservation:`); `NaN`/`Infinity` throw `RangeError`; stored keys are frozen | `scheduling keys order equal timestamps by namespaced ID and delete independently` (`src/structures/red-black-tree.test.ts:111-131`), `validates finite timestamps and freezes stored ScheduleKey objects` (`:205-220`) | **PASS** |
| A-06 | Red-Black Tree | `verifyInvariants()` across randomized operations | Tree matches sorted reference map on every step and after full drain | `matches a sorted reference after 6,000 seeded random insertions and deletions` (`src/structures/red-black-tree.test.ts:153-203`): 3 seeds (`7`, `42`, `2026`) × `2000` steps = **6,000** operations confirmed in code | **PASS** |
| A-07 | Red-Black Tree | Immutable snapshot export and intermediate playback frame capture | `exportSnapshot()` freezes snapshot/nodes with accurate `height`, `blackHeight`, links; `captureFrames: true` records `Before operation`, `Insert red node`, `Recolor nodes`, `Rotate left`, `Insertion complete`, `Remove node`, `Deletion complete` | `exports immutable structural snapshots and records rotation/recolor operation traces` (`src/structures/red-black-tree.test.ts:280-330`), `captures intermediate rotation, recolor, and deletion playback frames when enabled` (`:332-364`) | **PASS** |

### B. Reservation Lifecycle and Role Permissions (`backend/src/app.ts`, `backend/src/repositories.ts`, `backend/src/backend.test.ts`)

| ID | Category | Scenario | Expected Result | Evidence (Automated Test / Manual Check) | Status |
| --- | --- | --- | --- | --- | --- |
| B-01 | Lifecycle & Roles | Submission, approval, rejection, cancellation, and rescheduling (`replacesReservationId`) | Valid lifecycle transitions succeed, `replacesReservationId` links replacement, approving replacement cancels original and updates RBT, cancelling confirmed cancels pending replacement | `enforces Phase 3 reservation workflow, role permissions, conflicts, and Red-Black Tree sync` (`backend/src/backend.test.ts:208-430`), `supports reservation rescheduling, in-place academic block edits, and RBT playback frames` (`:772-1008`) | **PASS** |
| B-02 | Lifecycle & Roles | Competing pending requests for overlapping slots | Both pending requests submit (`201`); first approval succeeds (`200`); second approval fails with `409 SCHEDULE_CONFLICT` | `enforces Phase 3 reservation workflow...` (`backend/src/backend.test.ts:276-330`) | **PASS** |
| B-03 | Lifecycle & Roles | Role restrictions (`student`, `faculty`, `visitor` vs `personnel`) | Non-personnel receive `403 FORBIDDEN` on approve, facility creation, academic block creation/edit/delete, and non-owner cancel/reschedule; personnel blocked from rescheduling another user's reservation (`403`) | `backend.test.ts:303-310` (`student`/`faculty`/`visitor` approve -> `403 FORBIDDEN`), `:362-366` (non-owner cancel -> `403`), `:476-485` & `:577-580` (`student` block create/delete -> `403`), `:634-642` (`student` facility create -> `403`), `:825-850` (`faculty`/`personnel` reschedule & `student` block edit -> `403`) | **PASS** |
| B-04 | Lifecycle & Roles | Inactive facility protection | Submitting, approving, rescheduling to, or adding an academic block on an inactive facility returns `409 FACILITY_INACTIVE` | `backend.test.ts:263-268`, `:488-497`, `:674-683` (`FACILITY_INACTIVE`); `app.ts:491-497`, `:578-584`, `:739-741`, `:831-837`, `:896-902` | **PASS** |
| B-05 | Lifecycle & Roles | Input validation: invalid IDs, `end <= start`, blank/oversized title or purpose, unknown query params | Returns HTTP `400` with `INVALID_ID`, `INVALID_INTERVAL`, `INVALID_PURPOSE`, `INVALID_TITLE`, or `INVALID_QUERY` | Automated: `backend.test.ts:176-189` (`INVALID_ID`, `INVALID_QUERY`), `:251-262` (`INVALID_INTERVAL`, blank `INVALID_PURPOSE`). Disposable script (`repro-phase6.ts`): 251-char purpose -> `400 INVALID_PURPOSE`; 121-char block title -> `400 INVALID_TITLE` | **PASS** |

### C. Scheduling and Conflict Detection (`backend/src/schedule-index.ts`, `backend/src/backend.test.ts`)

| ID | Category | Scenario | Expected Result | Evidence (Automated Test / Manual Check) | Status |
| --- | --- | --- | --- | --- | --- |
| C-01 | Scheduling | Reject overlapping intervals in the same facility | Overlapping reservation submissions/approvals and overlapping academic blocks return `409 SCHEDULE_CONFLICT` | `backend.test.ts:269-274`, `:323-329`, `:554-563`, `:852-859`, `:893-898`; `schedule-index.ts:147-170` | **PASS** |
| C-02 | Scheduling | Allow adjacent half-open intervals (`[08:00, 10:00)` and `[10:00, 12:00)`) | Boundary-touching intervals are reported available and both can coexist in the facility RBT | `backend.test.ts:331-345` (`[1000, 2000)` & `[2000, 3000)`), `:523-544` (`[08:00, 10:00)` & `[10:00, 12:00)`), `red-black-tree.test.ts:237` | **PASS** |
| C-03 | Scheduling | Allow the same time slot in different facilities | Each facility maintains an independent `RedBlackTree`; identical `[start, end)` succeeds across distinct facilities | `backend.test.ts:346-359` (`secondRoom` `[1000, 2000)` approved concurrently with `activeLab` `[1000, 2000)`) | **PASS** |
| C-04 | Scheduling | Create, update in place (`PATCH /api/academic-blocks/:id`), and delete academic schedule blocks | Personnel can create, shift/edit in place (ignoring self-overlap), and delete blocks; conflicts with reservations are enforced | `backend.test.ts:500-593`, `:814-871`; note **DEF-01** on post-delete playback hydration | **PASS** *(with DEF-01)* |
| C-05 | Scheduling | Cancel confirmed reservation and immediately rebook freed slot | Cancellation removes `reservation:<id>` from the facility RBT and allows a new request/approval in `[1000, 2000)` | `backend.test.ts:368-417` | **PASS** |

### D. SQLite Persistence and Tree Reconstruction (`backend/src/db.ts`, `backend/src/backend.test.ts`)

| ID | Category | Scenario | Expected Result | Evidence (Automated Test / Manual Check) | Status |
| --- | --- | --- | --- | --- | --- |
| D-01 | Persistence | Migration paths from schema `v0`, `v1`, and `v2` to `v3` | Transactional upgrade to `user_version = 3` preserving existing rows and mapping legacy roles | `v0 -> v3` and `v1 -> v3`: `backend.test.ts:16-80`; `v2 -> v3`: verified via disposable `repro-phase6.ts` (`userVersion: 3`, `replacesReservationId: null`, preserved `purpose: "V2 booking"`) | **PASS** |
| D-02 | Persistence | Foreign-key enforcement, role `CHECK`, and `end_ms > start_ms` | Invalid role, `end_ms == start_ms`, and dangling `user_id` throw `SQLITE_CONSTRAINT_CHECK` / `SQLITE_CONSTRAINT_FOREIGNKEY` | `npm.cmd --prefix backend run db:verify` (`backend/src/db.ts:329-344`); `backend.test.ts:125` (facility capacity `CHECK`) | **PASS** |
| D-03 | Persistence | Reconstruction of per-facility trees from SQLite after server restart | Re-instantiating `createScheduleIndex(repositories)` restores identical active records, tree sizes, and valid RB invariants (serialized tree shape not explicitly asserted beyond size, membership, and invariants) | `backend.test.ts:418-423` (`restartedIndex` size `3`, membership, `verifyAllInvariants()`), `:594-598` (`rebuilt` size `1`, schedule length `1`, `verifyAllInvariants()`) | **PASS** |

### E. Frontend and Visualizer (`frontend/src/`)

| ID | Category | Scenario | Expected Result | Evidence (Automated Test / Manual Check) | Status |
| --- | --- | --- | --- | --- | --- |
| E-01 | Frontend & Visualizer | Switch among `student`, `faculty`, `visitor`, and `personnel` roles | Welcome role-selection screen and header role switcher update active actor, theme, and `#approval-queue` visibility | Code review: `frontend/src/pages/role-selection.ts:11-42,64-190`, `frontend/src/main.ts:103-179`; build verified (`npm.cmd --prefix frontend run build`), no live browser session run | **CODE REVIEW ONLY** |
| E-02 | Frontend & Visualizer | Facility directory, create facility, and toggle active/inactive | Personnel can submit `#facility-form` and toggle Active/Inactive; non-personnel inputs are disabled | Code review: `frontend/src/pages/facilities.ts:33-145`; build verified, no live browser session run | **CODE REVIEW ONLY** |
| E-03 | Frontend & Visualizer | Daily and weekly schedule views with `Asia/Manila` date/time display | Mode toggle (`daily`/`weekly`), date navigation, and `Asia/Manila` formatting via `formatManilaTimes`/`formatManilaRange` | Code review: `frontend/src/pages/schedule.ts:150-303`; build verified, no live browser session run | **CODE REVIEW ONLY** |
| E-04 | Frontend & Visualizer | Personal reservation history (`Only my requests`, status, and facility filters) | `#filter-mine`, `#filter-status`, and `#filter-facility` filter `latestReservations` cleanly | Code review: `frontend/src/pages/reservations.ts:120-151,228-230`; build verified, no live browser session run | **CODE REVIEW ONLY** |
| E-05 | Frontend & Visualizer | SVG RBT visualizer: red/black nodes, `L`/`R` edges, `NIL` toggle, node inspector, playback, and neighbor/conflict probe | Renders SVG pills (`#b91c1c` red / `#142329` black), `L`/`R` edge badges, `#tree-show-nil` toggle, `#tree-node-inspector`, step prev/next/current playback, and `#tree-probe-form` halos | Code review: `frontend/src/pages/visualizer.ts:156-557,605-685`; build verified, no live browser session run (affected by **DEF-01** on playback after academic block deletion) | **CODE REVIEW ONLY** |

---

## 4. Manual End-to-End Walkthrough

*No live browser session was executed during this automated verification pass; all steps remain unticked for the team's pre-demo browser walkthrough.*

1. [ ] **Role selection & facility setup (`Personnel`):** Select **Personnel** on the welcome screen, open **Facilities**, create a new active facility, and confirm it appears in the directory and initializes an empty RBT (`root = NIL`).
2. [ ] **Active/Inactive toggle (`Personnel` -> `Student`):** Toggle the new facility to **Inactive**, switch role to **Student**, attempt to submit a reservation for it, and confirm the UI displays an inactive-facility error; switch back to **Personnel** and reactivate it.
3. [ ] **Academic block & adjacency (`Personnel`):** Open **Schedule**, add an academic block for `08:00–10:00` (`Asia/Manila`), then verify daily and weekly views display the block in PHT.
4. [ ] **Reservation submission & conflict (`Student` & `Faculty`):** As **Student**, submit a request for `10:00–12:00` (adjacent, succeeds); as **Faculty**, submit an overlapping request for `11:00–13:00` (pending).
5. [ ] **Approval conflict prevention (`Personnel`):** Switch to **Personnel**, open **Approval Queue**, approve the Student `10:00–12:00` request, then attempt to approve the Faculty `11:00–13:00` request and confirm `409 SCHEDULE_CONFLICT` is shown.
6. [ ] **Personal history & filters (`Student`):** Switch to **Student**, open **Reservations**, toggle **Only my requests**, and filter by status (`Approved`) and facility.
7. [ ] **RBT Visualizer inspection (`Any role`):** Open **Visualizer**, select the facility, toggle **Show NIL leaves**, click a node to verify `#tree-node-inspector`, step through playback frames, and run a neighbor/conflict probe for `10:30–11:30` to confirm conflict highlighting.

---

## 5. Defects and Known Limitations

| ID | Severity | Status | Owner | Expected vs. Observed Behavior & Evidence | Impact |
| --- | --- | --- | --- | --- | --- |
| **DEF-01** | **High** | **Open** | Rai / Sean | **Expected:** `GET /api/facilities/:id/tree` playback frames hydrate all nodes present in each snapshot. **Observed:** `DELETE /api/academic-blocks/:id` (`backend/src/app.ts:638-642`) hard-deletes the row from SQLite before `GET /api/facilities/:id/tree` hydrates `playbackFrames` via `repositories.getAcademicBlock` (`app.ts:104-105`, `319-320`). Verified via `repro-phase6.ts`: after deleting root `academic:1`, `playbackFrames[0]` (`"Before operation"`) reported `size: 2`, `rootId: "academic:1"`, but `nodes` contained only 1 item (`["academic:2"]`). In `frontend/src/pages/visualizer.ts:368-369`, `byId.get(frame.rootId)` returns `undefined`, rendering a blank SVG for that frame. | Stepping backward into pre-deletion playback frames after removing an academic block produces mismatched `size`/orphan nodes or a blank diagram. |
| **DEF-02** | **Medium** | **Open** | Rai | **Expected:** Per `docs/scheduling-integration.md:19-21`, SQLite is the source of truth and tree updates/rebuilds must occur after commit. **Observed:** In `backend/src/app.ts` (`POST /api/academic-blocks:478-514`, `PATCH /api/academic-blocks/:id:560-606`, `POST /api/reservations:733-756`, `PATCH /api/reservations/:id/status:871-980`), `scheduleIndex.insertRecord` / `replaceRecord` runs *inside* `repositories.runInTransaction(...)`. In `backend/src/schedule-index.ts:212-215` and `:294-297`, the `catch` block calls `buildFacilityTree(facilityId)` *before* the rethrown error triggers SQLite `ROLLBACK`. | If an in-memory tree mutation throws after the SQLite write inside a transaction, `buildFacilityTree` reads uncommitted SQLite state before rollback, desynchronizing the in-memory RBT from SQLite. |
| **DEF-03** | **Low** *(Design / UX Inconsistency)* | **Open** | Rai | **Expected (vs. ordinary submission):** `POST /api/reservations` (`app.ts:743-753`, `docs/phase-3.md:35-39`) rejects overlapping slots at submission time with `409 SCHEDULE_CONFLICT`. **Observed:** `POST /api/reservations/:id/reschedule` (`app.ts:761-850`) omits a submission-time conflict check and allows conflicting pending reschedules (`201 Created`), deferring conflict rejection to `PATCH /api/reservations/:id/status` (`409 SCHEDULE_CONFLICT`). Note: `backend/src/backend.test.ts:873-898` explicitly asserts this behavior (`badReschedule.status === 201`, `badApprove.status === 409`). | Double-booking is still prevented at approval time, but requesters can submit reschedule requests that are guaranteed to fail approval. |
| **DEF-04** | **Low** *(Doc Drift)* | **Open** | Rai | **Expected:** `README.md` matches the active SQLite schema version. **Observed:** `README.md:95` states the backend migrates `ic217.sqlite` to **schema v2**, whereas `backend/src/db.ts:77,166-174` migrates to **schema v3** (adding `replaces_reservation_id`). `README.md` also omits `POST /api/reservations/:id/reschedule` and `PATCH /api/academic-blocks/:id` from its notes. | Minor documentation mismatch for graders/new setups. |

---

## 6. Phase 6 Sign-Off

- **Passed Exit Criteria:**
  - All 22 Red-Black Tree unit and 6,000-operation randomized invariant tests pass (`npm.cmd test`).
  - Root, backend, and frontend TypeScript checks and Vite production build pass with zero errors.
  - All 7 backend/SQLite integration suites pass against Node `v26.13.1` (`npm.cmd --prefix backend test` outside sandbox loopback restriction), covering reservation lifecycle, role permissions, $O(\log n)$ conflict detection, adjacency, cancellation/rebooking, rescheduling, academic blocks, and SQLite persistence/migrations.
  - Disposable SQLite `db:init`, `db:verify`, and `db:seed` succeed on schema `v3`.
- **Open Criteria Preventing Full Sign-Off:**
  - **DEF-01 (High):** Playback frame hydration breaks on hard-deleted academic blocks.
  - **DEF-02 (Medium):** `buildFacilityTree` error recovery executes inside `runInTransaction` prior to SQLite rollback.
  - **Manual E2E Browser Walkthrough (Category E):** Frontend/visualizer scenarios (`E-01`–`E-05`) are verified by TypeScript build and code review only; live browser execution checklist in Section 4 remains to be completed by the team.
- **Sign-Off Verdict:** **CONDITIONAL / NOT FULLY SIGNED OFF** — Core data structure and scheduling correctness are verified, but **DEF-01** (High), **DEF-02** (Medium), and the live browser walkthrough must be completed before Phase 6 final sign-off.

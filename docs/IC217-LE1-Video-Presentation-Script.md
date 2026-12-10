# IC 217 – Data Structures (LE1: Project 1)
# Video Presentation Script & Run of Show

**Project:** Campus Facility Reservation and Scheduling Management System Using Red-Black Tree  
**Institution:** University of Southeastern Philippines – College of Information and Computing  
**Target Duration:** 8 minutes 00 seconds (within the 5–10 minute requirement)  
**Presenters:**
- **Sean** — Introduction, Problem Context & Live UI Walkthrough
- **Bon** — Red-Black Tree Theory, Invariants, Operations & Data-Structure Justification
- **Rai** — Backend Architecture, SQLite Persistence, Conflict API & Restart Verification

---

## Pre-Recording Setup Checklist (Before Pressing Record)

1. Open two PowerShell terminals in `source-code/` (using Node.js 24 LTS or newer).
2. Seed a clean demo database and start both servers:
   ```powershell
   npm.cmd --prefix backend run db:seed
   npm.cmd --prefix backend run dev
   npm.cmd --prefix frontend run dev
   ```
3. Open `http://127.0.0.1:5173` in a clean 1280×860 browser window (starting on the **Role Selection** screen `#role-screen`).
4. Have a code editor tab ready on `src/structures/red-black-tree.ts` and `backend/src/schedule-index.ts` for brief code callouts.

---

## Timed Run of Show

### Segment 1 — Introduction & Case Study Problem (`0:00 – 1:00`)
**Speaker:** **Sean**

| Time | Screen / Action | Spoken Script |
| :--- | :--- | :--- |
| **0:00** | Show **Role Selection** (`http://127.0.0.1:5173`) | **Sean:** "Good day, Ma'am Vera and classmates. We are presenting our IC 217 Learning Evidence 1 project: the **Campus Facility Reservation and Scheduling Management System** for USeP–CIC, powered by a custom **Red-Black Tree**." |
| **0:18** | Hover over the four role cards (`Student`, `Faculty`, `Visitor`, `Personnel`) | **Sean:** "At the College of Information and Computing, lecture rooms, programming labs, and conference rooms are shared by Students, Faculty, Visitors, and Department Personnel. Without an ordered interval index, scheduling faces four core issues: competing pending requests causing double-bookings, combining approved reservations with academic class blocks into one timeline, dynamic cancellations or reschedules, and fast chronological schedule queries." |
| **0:52** | *(Handoff)* | **Sean:** "To explain why we chose a Red-Black Tree and how it guarantees conflict-free scheduling, I'll hand it over to Bon." |

---

### Segment 2 — Red-Black Tree Background, 5 Invariants & Justification (`1:00 – 2:45`)
**Speaker:** **Bon**

| Time | Screen / Action | Spoken Script |
| :--- | :--- | :--- |
| **1:00** | Show `src/structures/red-black-tree.ts` (top of class + `TreeNode`) or Fig. 1 & Fig. 2 | **Bon:** "Thanks, Sean. A **Red-Black Tree** is a self-balancing binary search tree that maintains five invariants on every update: first, every node is either red or black; second, the root is always black; third, every `NIL` leaf is black; fourth, a red node cannot have a red child; and fifth, every path from a node to its descendant `NIL` leaves contains the exact same number of black nodes." |
| **1:35** | Highlight `compareScheduleKeys` (`start`, `id`) | **Bon:** "These five invariants guarantee a worst-case height of at most $2\log_2(n + 1)$, so search, insertion, deletion, predecessor, and successor all run in **$O(\log n)$ worst-case time**." |
| **1:50** | Show Comparison Table (Sec. 1.3) / Fig. 1 Height Chart | **Bon:** "Why is a Red-Black Tree the appropriate solution over the alternatives? First, an **unbalanced BST** degrades to $O(n)$ height when class schedules are inserted in chronological order. Second, a **Binary Heap** only exposes the global minimum or maximum—it cannot answer arbitrary `predecessor`, `successor`, or `[start, end)` range queries. Third, a **Splay Tree** mutates the tree on every read probe and only offers amortized $O(\log n)$ bounds. Fourth, a **B-Tree** is optimized for disk blocks—SQLite already uses B-Trees on disk—whereas in memory, binary rotations are simpler. Finally, compared to an **AVL Tree**, a Red-Black Tree trades a slightly looser height constant for **bounded rotations**: at most **2 rotations on insertion** and **3 on deletion**, which suits frequent approvals and cancellations." |
| **2:40** | *(Handoff)* | **Bon:** "Next, let's walk through insert, search, and delete mechanisms live in our SVG visualizer." |

---

### Segment 3 — Insert, Search, Delete Mechanisms & Live SVG Visualizer (`2:45 – 4:45`)
**Speaker:** **Bon** *(narration)* + **Sean** *(UI clicks)*

| Time | Screen / Action | Spoken Script |
| :--- | :--- | :--- |
| **2:45** | **Sean** selects **Personnel (Elena Cruz)** → clicks **RBT Visualizer** → selects `IC Lecture Room 101` (4 seeded academic blocks) | **Bon:** "Here is `IC Lecture Room 101` with four seeded academic blocks. Every node uses a `ScheduleKey` of UTC start milliseconds plus a namespaced ID like `academic:2` so reservations and class blocks never collide. Notice the black `NIL` sentinel leaves." |
| **3:10** | **Sean** clicks a node (e.g., `academic:2`) to show **Selected node inspector**, then enters Probe `2026-12-09`, `09:00`–`11:00` and clicks **Probe tree neighbors** | **Bon:** "For **Search and Conflict Checking**, we use half-open `[start, end)` intervals. When we probe `Dec 9, 09:00–11:00`, `schedule-index.ts` runs just two $O(\log n)$ lookups: `predecessor(probe)` checks if the previous booking ends after `09:00`, and `successor(probe)` checks if the next booking starts before `11:00`. Here both pass, so the slot is available." |
| **3:45** | **Sean** navigates to **Request facility** as **Maria Santos · Student**, enters `IC Lecture Room 101`, `2026-12-09`, `09:00`–`11:00`, Purpose: `"IC 217 Study Group Session"`, clicks **Check availability** → **Submit reservation request** | **Sean:** "Notice that when Maria submits a **pending** request, it stays in SQLite and does **not** enter the Red-Black Tree yet—that's our pending-outside-tree invariant." |
| **4:10** | **Sean** switches to **Elena Cruz · Department Personnel**, opens **Approval Queue**, clicks **Approve** on Maria's request, then opens **RBT Visualizer** for `IC Lecture Room 101` and steps through **Previous step / Next step** (`Step 1 of 3` → `Step 3 of 3`) | **Bon:** "When Elena approves the request, `insert()` places `reservation:1` as a red leaf and runs `fixInsertion`—handling red-uncle recoloring or LR/RL and LL/RR rotations—while our playback bar lets us inspect every intermediate step before invariant verification completes." |
| **4:35** | **Bon** briefly explains `delete()` | **Bon:** "Symmetrically, when an approved booking is cancelled, `delete()` transplants 0/1-child nodes or replaces 2-child nodes with their in-order successor, and `fixDeletion` restores black-height across the four sibling cases." |

---

### Segment 4 — End-to-End Workflow, Visible Conflict & Persistence (`4:45 – 7:15`)
**Speaker:** **Rai** *(narration)* + **Sean** *(UI & terminal)*

| Time | Screen / Action | Spoken Script |
| :--- | :--- | :--- |
| **4:45** | **Sean** switches to **Prof. Marco Reyes · Faculty** → **Request facility** → `IC Lecture Room 101`, `2026-12-09`, `10:00`–`12:00`, Purpose: `"CS 212 Midterm Review"` → **Submit reservation request** | **Rai:** "Now let's test competing overlapping requests. Prof. Reyes submits a pending request from `10:00` to `12:00`—overlapping Maria's approved `09:00–11:00` booking." |
| **5:10** | **Sean** switches back to **Elena Cruz · Department Personnel** → **Approval Queue** → clicks **Approve** on Prof. Reyes's `10:00–12:00` request | **Rai:** "When Elena attempts to approve Prof. Reyes's overlapping request, `scheduleIndex.findConflict()` detects `reservation:1` in $O(\log n)$ time, returns **HTTP 409 Conflict**, and displays the red error banner right in the Approval Queue: *'Cannot approve because this time slot overlaps another approved reservation.'*" |
| **5:40** | **Sean** opens **Reservations**, finds Maria's `Approved` reservation, and clicks **Cancel reservation**; then returns to **Approval Queue** and clicks **Approve** on Prof. Reyes's request | **Rai:** "Once Maria's reservation is cancelled, `delete()` removes `reservation:1` from the facility's Red-Black Tree immediately. Now Elena can approve Prof. Reyes's `10:00–12:00` slot, which succeeds and inserts `reservation:2` into the tree." |
| **6:15** | **Sean** switches to backend terminal, stops it (`Ctrl+C`), restarts `npm.cmd --prefix backend run dev`, then refreshes **RBT Visualizer** for `IC Lecture Room 101` | **Rai:** "Finally, let's verify durability. All mutations run inside `runScheduleTransaction` against SQLite schema v3 with `STRICT` tables. When we restart the backend server, `rebuildAll()` reconstructs every facility's Red-Black Tree from SQLite and verifies all invariants—and `reservation:2` is still indexed right in the tree." |

---

### Segment 5 — Verification Summary & Closing (`7:15 – 8:00`)
**Speaker:** **Sean** / **Team**

| Time | Screen / Action | Spoken Script |
| :--- | :--- | :--- |
| **7:15** | Show terminal running `npm.cmd test` (24/24) and `npm.cmd --prefix backend test` (8/8) | **Sean:** "Our implementation is verified by 24 Red-Black Tree unit tests—including a 6,000-operation randomized reference test—plus 8 backend integration tests covering schema migrations, conflicts, rescheduling, and transaction rollback." |
| **7:40** | Show **Dashboard** / **RBT Visualizer** | **Sean:** "Together, the Red-Black Tree interval index, SQLite ACID transactions, and live SVG visualizer deliver a fast, verifiable scheduling system for USeP–CIC. Thank you for watching!" |

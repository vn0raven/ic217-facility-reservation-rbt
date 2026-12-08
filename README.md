# Campus Facility Reservation and Scheduling Management System

IC 217 – Data Structures (Learning Evidence 1: Project 1)  
University of Southeastern Philippines – College of Information and Computing

## Team

- Bon – Data Structures and Algorithms
- Rai – Backend Development & SQLite
- Sean – Frontend Development & Visualizer

## Technology

- Vite 7 + TypeScript 5.9
- Node.js 24 LTS + Express 5
- SQLite via `better-sqlite3` (Schema v3, STRICT tables)
- Custom `RedBlackTree<K, V>` interval index

## System Overview

The system manages shared academic facility reservations and class schedules using a per-facility **Red-Black Tree** (`src/structures/red-black-tree.ts`) backed by durable **SQLite** persistence (`backend/src/db.ts`, schema v3). Key capabilities include:

- **O(log n) Interval Conflict Detection:** Half-open `[start, end)` scheduling intervals checked via `predecessor` and `successor` lookups.
- **Role-Based Demonstration Workflows:** Interactive role switching across Student, Faculty, Visitor, and Department Personnel (`#role-screen`, `#dashboard`, `#facilities`, `#schedule`, `#reservation`, `#reservations`, `#approval-queue`).
- **Interactive SVG Red-Black Tree Visualizer (`#visualizer`):** Live structural snapshot export, `NIL` sentinel toggle, node inspector, neighbor/conflict probing, and step-by-step rotation/recoloring playback.
- **Transactional Synchronization:** SQLite writes and in-memory Red-Black Tree mutations run inside `runScheduleTransaction`; unexpected indexing failures roll back SQLite and rebuild the affected facility tree.

## Local Setup

Use **Node.js 24 LTS** (or newer) and `npm`. Run these commands from the `source-code/` root directory in PowerShell. Each workspace (`source-code/`, `backend/`, `frontend/`) has its own `package-lock.json` and `tsconfig.json`.

```powershell
npm.cmd ci
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm.cmd --prefix backend run db:seed
```

`db:seed` idempotently populates four demonstration campus users (one per role), five sample IC facilities, and five non-overlapping academic schedule blocks across the current `Asia/Manila` week (giving `IC Lecture Room 101` a balanced multi-level Red-Black Tree out of the box).

The backend defaults to port `3001` without a local `.env`. Keep that port for the default Vite proxy. Run each server in a separate PowerShell window from `source-code/`:

```powershell
npm.cmd --prefix backend run dev
```

```powershell
npm.cmd --prefix frontend run dev
```

Open `http://127.0.0.1:5173` in a browser to access the application. Switch demonstration roles in the header selector to test Student, Faculty, Visitor, and Department Personnel workflows.

While both servers are running, you can verify the REST API endpoints from PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/users
Invoke-RestMethod http://127.0.0.1:5173/api/facilities
Invoke-RestMethod http://127.0.0.1:5173/api/facilities/1/tree
Invoke-RestMethod http://127.0.0.1:5173/api/academic-blocks
Invoke-RestMethod http://127.0.0.1:5173/api/reservations
```

The frontend production build writes static assets to `frontend/dist`. Hosting those files in production requires routing `/api/*` requests to the Express backend.

## Verification

Run the full test and build suite from `source-code/`:

```powershell
npm.cmd test
npm.cmd exec -- tsc --noEmit
npm.cmd --prefix backend run typecheck
npm.cmd --prefix backend test
npm.cmd --prefix backend run db:init
npm.cmd --prefix backend run db:verify
npm.cmd --prefix backend run db:seed
npm.cmd --prefix frontend run build
```

The backend initializes and transactionally migrates `backend/data/ic217.sqlite` to **schema v3** on startup, upgrading earlier `v0`, `v1`, and `v2` databases without losing existing rows. Database verification (`db:verify`) exercises sample writes across all four STRICT tables, validates role, interval, and foreign-key constraints, and rolls back the sample rows.

To run database scripts or servers against an isolated database file, set `$env:SQLITE_PATH` to an absolute file path before running the command.

## Documentation

- [Final Project Documentation](docs/final-documentation.md) (source for `IC217-LE1-Documentation.docx`)
- [Red-Black Tree Complexity & Design](docs/red-black-tree.md)
- [Scheduling Integration Notes](docs/scheduling-integration.md)

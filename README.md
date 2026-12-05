# Campus Facility Reservation and Scheduling Management System

IC 217 — Data Structures
University of Southeastern Philippines

## Team

- Bon — Data Structures and Algorithms
- Rai — Backend Development
- Sean — Frontend Development

## Run locally

Requires Node.js 24 or newer.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:3001. For frontend development, run `npm run dev` by itself and open the URL printed by Vite. Vite serves the API and frontend from the same address.

The Node server stores bookings in `campus.db` by default. Set `CAMPUS_DB` to a separate SQLite file for a fresh demo. The four role options represent shared demo profiles. A server-issued session controls API permissions for the selected profile. The role selector is intentionally available without a login for local demonstrations.

## Demonstrate the core workflow

1. Select **Student** and submit a facility request under **Reservations**.
2. Switch to **Personnel** and approve it in **Approval Queue**. Confirm that the interval appears under **Facilities**.
3. Open **Red-Black Tree Visualizer**, select the same facility, and step through the latest indexed operation. Add consecutive class blocks to demonstrate rotations and recoloring.
4. Switch back to **Student** and request a reschedule. The original booking stays approved until Personnel approves the replacement. Try an overlapping interval to see the approval conflict.
5. Cancel the approved booking and verify that its history remains under **Reservations** while its time slot is free.

SQLite persists approvals, pending requests, class blocks, and reservation history. The server reconstructs facility trees on demand after restart. Playback frames for the latest committed tree operation per facility are kept in server memory.

## Verify

```sh
npm test
npx tsc --noEmit
npm run build
```

The integration tests use a temporary SQLite database and a loopback HTTP server.

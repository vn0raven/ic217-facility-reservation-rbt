import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { roles, type Booking, type Facility, type Role } from "../src/domain.ts";
import { RedBlackTree, compareScheduleKeys, type ScheduleKey, type TreeSnapshot } from "../src/structures/red-black-tree.ts";

type Frame = { operation: string; root: TreeSnapshot<ScheduleKey, Booking> | null };
export const facilities: Facility[] = [
  { id: "gym", name: "Campus Gymnasium", location: "Athletics Complex" },
  { id: "hall", name: "Multipurpose Hall", location: "Administration Building" },
  { id: "lab", name: "Computer Laboratory", location: "College of Information and Computing" },
];

class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function requirePermission(allowed: boolean): asserts allowed {
  if (!allowed) throw new RequestError(403, "Your role cannot perform this action.");
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16_384) throw new RequestError(413, "Request is too large.");
    chunks.push(chunk);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString());
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    // Return the same validation error for malformed JSON and invalid shapes.
  }
  throw new RequestError(400, "Expected a JSON object.");
}

export function createCampusApp(filename: string) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, facility TEXT NOT NULL, owner TEXT NOT NULL,
      label TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL CHECK(start < end),
      status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','cancelled')),
      kind TEXT NOT NULL CHECK(kind IN ('reservation','class')), replaces TEXT
    );
    CREATE INDEX IF NOT EXISTS schedule ON bookings (facility, status, start, id);
  `);
  const sessions = new Map<string, Role>();
  const schedules = new Map<string, RedBlackTree<ScheduleKey, Booking>>();
  const versionQuery = db.prepare("PRAGMA data_version");
  let version = versionQuery.get()?.data_version;
  const framesByFacility = new Map<string, Frame[]>();
  const get = db.prepare("SELECT * FROM bookings WHERE id = ?");
  const all = db.prepare("SELECT * FROM bookings ORDER BY start, id");
  const indexed = db.prepare("SELECT * FROM bookings WHERE facility = ? AND status = 'approved' ORDER BY start, rowid");
  const insert = db.prepare("INSERT INTO bookings VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const update = db.prepare("UPDATE bookings SET facility = ?, label = ?, start = ?, end = ?, status = ? WHERE id = ?");
  const key = (entry: Booking) => ({ start: entry.start, id: entry.id });

  function syncSchedules() {
    const next = versionQuery.get()?.data_version;
    if (next === version) return;
    schedules.clear();
    framesByFacility.clear();
    version = next;
  }

  function treeFor(facility: string) {
    const existing = schedules.get(facility);
    if (existing) return existing;
    const tree = new RedBlackTree<ScheduleKey, Booking>(compareScheduleKeys);
    for (const row of indexed.all(facility)) {
      const booking = row as unknown as Booking;
      if (conflict(tree, booking)) throw new Error("Overlapping entries in the saved schedule.");
      tree.insert(key(booking), booking);
    }
    schedules.set(facility, tree);
    return tree;
  }

  function conflict(tree: RedBlackTree<ScheduleKey, Booking>, candidate: Booking) {
    const probe = { start: candidate.start, id: "" };
    return [tree.predecessor(probe), tree.lowerBound(probe)].some(entry =>
      entry && candidate.start < entry.value.end && entry.value.start < candidate.end);
  }

  function details(body: Record<string, unknown>) {
    const { facility, start, end } = body;
    const label = typeof body.label === "string" ? body.label.trim() : "";
    if (typeof facility !== "string" || !facilities.some(item => item.id === facility) ||
        typeof start !== "number" || typeof end !== "number" ||
        !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start < 0 || end > 253402271999999 || start >= end || !label || label.length > 120) {
      throw new RequestError(400, "Choose a facility, enter a title, and provide a valid start and end time.");
    }
    return { facility, label, start, end };
  }

  function save(entry: Booking) {
    insert.run(entry.id, entry.facility, entry.owner, entry.label, entry.start, entry.end, entry.status, entry.kind, entry.replaces);
  }

  function mutate(role: Role, body: Record<string, unknown>) {
    const traces = new Map<string, Frame[]>();
    const trees = new Map<string, ReturnType<typeof treeFor>>();
    function tree(facility: string) {
      const existing = trees.get(facility);
      if (existing) return existing;
      const frames: Frame[] = [];
      const original = treeFor(facility);
      frames.push({ operation: "Before operation", root: original.snapshot() });
      const next = original.fork((operation, root) => frames.push({ operation, root }));
      traces.set(facility, frames);
      trees.set(facility, next);
      return next;
    }

    function remove(entry: Booking) {
      if (!tree(entry.facility).delete(key(entry))) throw new Error("Schedule entry is missing.");
    }

    function approve(entry: Booking) {
      const schedule = tree(entry.facility);
      if (conflict(schedule, entry)) throw new RequestError(409, "This time overlaps an approved reservation or class block.");
      schedule.insert(key(entry), { ...entry, status: "approved" });
    }

    function cancel(entry: Booking) {
      if (entry.status === "approved") remove(entry);
      update.run(entry.facility, entry.label, entry.start, entry.end, "cancelled", entry.id);
      db.prepare("UPDATE bookings SET status = 'cancelled' WHERE replaces = ? AND status = 'pending'").run(entry.id);
    }

    db.exec("BEGIN IMMEDIATE");
    try {
      syncSchedules();
      const action = body.action;
      if (action === "request" || action === "class") {
        requirePermission(action === "class" ? role === "Personnel" : role !== "Personnel");
        const entry: Booking = {
          ...details(body), id: randomUUID(), owner: role, replaces: null,
          kind: action === "class" ? "class" : "reservation",
          status: action === "class" ? "approved" : "pending",
        };
        if (entry.status === "approved") approve(entry);
        save(entry);
      } else {
        const entry = (typeof body.id === "string" ? get.get(body.id) : undefined) as Booking | undefined;
        if (!entry) throw new RequestError(404, "Booking was not found.");
        if (action === "approve" || action === "reject") {
          requirePermission(role === "Personnel");
          if (entry.status !== "pending") throw new RequestError(409, "This request has already been decided.");
          if (action === "approve") {
            if (entry.replaces) {
              const previous = get.get(entry.replaces) as Booking | undefined;
              if (previous?.status !== "approved") throw new RequestError(409, "The original reservation is no longer approved.");
              remove(previous);
              update.run(previous.facility, previous.label, previous.start, previous.end, "cancelled", previous.id);
            }
            approve(entry);
          }
          update.run(entry.facility, entry.label, entry.start, entry.end, action === "approve" ? "approved" : "rejected", entry.id);
        } else if (action === "cancel") {
          requirePermission(role === "Personnel" || (entry.kind === "reservation" && role === entry.owner));
          if (entry.status !== "approved" && entry.status !== "pending") throw new RequestError(409, "This booking is already closed.");
          cancel(entry);
        } else if (action === "reschedule") {
          requirePermission(role !== "Personnel" && role === entry.owner && entry.kind === "reservation");
          if (entry.status !== "approved") throw new RequestError(409, "Only approved reservations can be rescheduled.");
          if (db.prepare("SELECT id FROM bookings WHERE replaces = ? AND status = 'pending'").get(entry.id)) {
            throw new RequestError(409, "A reschedule request is already pending.");
          }
          save({ ...entry, ...details(body), id: randomUUID(), status: "pending", replaces: entry.id });
        } else if (action === "edit-class") {
          requirePermission(role === "Personnel" && entry.kind === "class");
          if (entry.status !== "approved") throw new RequestError(409, "This class block is closed.");
          const next = { ...entry, ...details(body) };
          remove(entry);
          approve(next);
          update.run(next.facility, next.label, next.start, next.end, next.status, next.id);
        } else {
          throw new RequestError(400, "Unknown booking action.");
        }
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    for (const [facility, updated] of trees) schedules.set(facility, updated.fork());
    for (const [facility, frames] of traces) framesByFacility.set(facility, frames);
  }

  function session(request: IncomingMessage) {
    const token = request.headers.cookie?.match(/(?:^|;\s*)campus_session=([\w-]+)/)?.[1];
    return token ? { token, role: sessions.get(token) } : undefined;
  }

  function json(response: ServerResponse, status: number, body: unknown) {
    response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify(body));
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      const current = session(request);
      if (request.method === "POST" && url.pathname.startsWith("/api/") &&
          !request.headers["content-type"]?.startsWith("application/json")) {
        throw new RequestError(415, "Send requests as JSON.");
      }
      if (request.method === "POST" && url.pathname === "/api/session") {
        const { role } = await readBody(request);
        if (!roles.includes(role as Role)) throw new RequestError(400, "Select a valid demo role.");
        const token = randomUUID();
        if (current) sessions.delete(current.token);
        sessions.set(token, role as Role);
        response.setHeader("Set-Cookie", `campus_session=${token}; HttpOnly; SameSite=Strict; Path=/`);
        json(response, 200, { role });
      } else if (request.method === "GET" && url.pathname === "/api/state") {
        const rows = all.all() as unknown as Booking[];
        const schedule = rows.filter(entry => entry.status === "approved").map(entry => ({
          id: entry.id, facility: entry.facility, start: entry.start, end: entry.end, kind: entry.kind,
          label: entry.kind === "class" ? entry.label : "Reserved",
        }));
        const bookings = rows.filter(entry => current?.role === "Personnel" || entry.owner === current?.role);
        json(response, 200, { role: current?.role ?? null, facilities, schedule, bookings });
      } else if (request.method === "GET" && url.pathname === "/api/tree") {
        const facility = url.searchParams.get("facility");
        if (!facility || !facilities.some(item => item.id === facility)) throw new RequestError(404, "Facility was not found.");
        syncSchedules();
        const tree = treeFor(facility);
        const frames = framesByFacility.get(facility) ?? [{ operation: "Current tree", root: tree.snapshot() }];
        // Keep the visualizer focused on keys and relationships, without request details.
        function publicNode(node: Frame["root"]): unknown {
          return node && { key: node.entry.key, color: node.color, left: publicNode(node.left), right: publicNode(node.right) };
        }
        json(response, 200, {
          valid: tree.verifyInvariants(),
          frames: frames.map(frame => ({ operation: frame.operation, root: publicNode(frame.root) })),
        });
      } else if (request.method === "POST" && url.pathname === "/api/bookings") {
        const role = current?.role;
        if (!role) throw new RequestError(401, "Select a demo role first.");
        const body = await readBody(request);
        mutate(role, body);
        json(response, 200, { ok: true });
      } else if (request.method === "GET" && (url.pathname === "/" || /^\/assets\/[\w.-]+\.(js|css)$/.test(url.pathname))) {
        const file = url.pathname === "/" ? "/index.html" : url.pathname;
        let contents: Buffer;
        try {
          contents = await readFile(new URL(`../dist${file}`, import.meta.url));
        } catch {
          throw new RequestError(404, "Build the frontend or open the Vite dev server.");
        }
        const mime = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
        response.writeHead(200, { "Content-Type": `${mime}; charset=UTF-8` });
        response.end(contents);
      } else {
        throw new RequestError(404, "Page not found.");
      }
    } catch (error) {
      if (!(error instanceof RequestError)) console.error(error);
      json(response, error instanceof RequestError ? error.status : 500, {
        error: error instanceof RequestError ? error.message : "The server could not complete the request.",
      });
    }
  }
  return { handle, close: () => db.close() };
}

export function createCampusServer(filename: string) {
  const app = createCampusApp(filename);
  const server = createServer(app.handle);
  server.on("close", app.close);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3001);
  createCampusServer(process.env.CAMPUS_DB ?? "campus.db").listen(port, "127.0.0.1", () =>
    console.log(`Campus Facilities running at http://127.0.0.1:${port}`));
}

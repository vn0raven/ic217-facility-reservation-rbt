import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createCampusServer } from "./server.ts";
import type { Booking, Role } from "../src/domain.ts";

async function launch(db: string) {
  const server = createCampusServer(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}

function client(url: string) {
  let cookie = "";
  async function call(path: string, expected: number, data?: object) {
    const response = await fetch(`${url}/api/${path}`, {
      method: data ? "POST" : "GET",
      headers: { Cookie: cookie, ...(data ? { "Content-Type": "application/json" } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    });
    const result = await response.json();
    assert.equal(response.status, expected, JSON.stringify(result));
    const session = response.headers.get("set-cookie");
    if (session) cookie = session.split(";")[0];
    return result;
  }
  return {
    cookie: () => cookie,
    role: (role: Role) => call("session", 200, { role }),
    state: () => call("state", 200) as Promise<{ role: Role | null; bookings: Booking[]; schedule: Booking[] }>,
    action: (action: string, fields: object, expected = 200) => call("bookings", expected, { action, ...fields }),
    tree: (facility = "gym") => call(`tree?facility=${facility}`, 200) as Promise<{
      valid: boolean;
      frames: { operation: string; root: { key: { start: number }; color: string } | null }[];
    }>,
  };
}

const slot = (label: string, start: number, end: number, facility = "gym") => ({ label, start, end, facility });

test("reservation lifecycle enforces permissions, resolves conflicts, and preserves history across restarts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "campus-test-"));
  const db = join(directory, "campus.db");
  let host: Awaited<ReturnType<typeof launch>> | undefined;
  try {
    host = await launch(db);
    const student = client(host.url);
    const faculty = client(host.url);
    const visitor = client(host.url);
    const personnel = client(host.url);
    await student.action("request", slot("Unauthorized", 100, 200), 401);
    await student.role("Student");
    await faculty.role("Faculty");
    await visitor.role("Visitor");
    await personnel.role("Personnel");

    await student.action("request", slot("Student booking", 100, 200));
    await faculty.action("request", slot("Faculty booking", 100, 250));
    const original = (await student.state()).bookings[0];
    const competing = (await faculty.state()).bookings[0];
    assert.deepEqual((await visitor.state()).bookings, []);
    await student.action("approve", { id: original.id }, 403);
    await faculty.action("cancel", { id: original.id }, 403);
    await student.action("class", slot("Unauthorized class", 50, 90), 403);
    await personnel.action("approve", { id: original.id });
    await personnel.action("approve", { id: competing.id }, 409);
    assert.equal((await visitor.state()).schedule[0].label, "Reserved");
    assert.equal((await faculty.state()).bookings[0].status, "pending");
    await personnel.action("reject", { id: competing.id });

    await personnel.action("class", slot("Adjacent class", 200, 300));
    await personnel.action("class", slot("Other facility class", 100, 200, "lab"));
    await personnel.action("class", slot("Conflicting class", 199, 210), 409);
    const adjacent = (await personnel.state()).bookings.find(entry => entry.label === "Adjacent class")!;
    await personnel.action("edit-class", { id: adjacent.id, ...slot("Overlapping class edit", 150, 300) }, 409);
    assert.equal((await personnel.state()).bookings.find(entry => entry.id === adjacent.id)?.start, 200);
    await personnel.action("edit-class", { id: adjacent.id, ...slot("Updated class", 250, 350) });

    await student.action("reschedule", { id: original.id, ...slot("Conflicting replacement", 300, 400) });
    const conflicting = (await student.state()).bookings.find(entry => entry.status === "pending")!;
    await personnel.action("approve", { id: conflicting.id }, 409);
    assert.equal((await student.state()).bookings.find(entry => entry.id === original.id)?.status, "approved");
    await student.action("cancel", { id: conflicting.id });
    await student.action("reschedule", { id: original.id, ...slot("Replacement", 350, 450) });
    const replacement = (await student.state()).bookings.find(entry => entry.status === "pending")!;
    await personnel.action("approve", { id: replacement.id });
    const history = (await student.state()).bookings;
    assert.equal(history.find(entry => entry.id === original.id)?.status, "cancelled");
    assert.equal(history.find(entry => entry.id === replacement.id)?.status, "approved");
    const playback = await personnel.tree();
    assert.equal(playback.valid, true);
    assert(playback.frames.some(frame => frame.operation === "Remove node"));
    assert(playback.frames.some(frame => frame.operation === "Insert red node"));

    await visitor.action("request", slot("Race one", 500, 600, "hall"));
    await faculty.action("request", slot("Race two", 500, 600, "hall"));
    const racing = (await personnel.state()).bookings.filter(entry => entry.facility === "hall");
    const results = await Promise.all(racing.map(entry => fetch(`${host!.url}/api/bookings`, {
      method: "POST",
      headers: { Cookie: personnel.cookie(), "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve", id: entry.id }),
    })));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    for (const result of results) await result.json();

    await host.close();
    host = await launch(db);
    const restored = client(host.url);
    await restored.role("Personnel");
    assert.equal((await restored.state()).schedule.length, 4);
    const reconstructed = await restored.tree("lab");
    assert.equal(reconstructed.frames[0].root?.key.start, 100);
    assert.equal(reconstructed.frames[0].root?.color, "black");
    await restored.action("class", slot("Blocked after restart", 400, 500), 409);
    await restored.action("cancel", { id: replacement.id });
    await restored.action("class", slot("Freed slot", 350, 450));
    assert.equal((await restored.state()).bookings.find(entry => entry.id === replacement.id)?.status, "cancelled");
  } finally {
    await host?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("playback exposes actual rotations, recoloring and deletion states", async () => {
  const host = await launch(":memory:");
  try {
    const staff = client(host.url);
    await staff.role("Personnel");
    for (const start of [100, 200, 300]) await staff.action("class", slot(String(start), start, start + 50));
    const tree = await staff.tree();
    assert.equal(tree.valid, true);
    assert.equal(tree.frames[0].root?.key.start, 100);
    assert(tree.frames.some(frame => frame.operation === "Rotate left" && frame.root?.key.start === 200));
    assert(tree.frames.some(frame => frame.operation === "Recolor nodes"));
    assert.equal(tree.frames.at(-1)?.root?.color, "black");
    const middle = (await staff.state()).bookings.find(entry => entry.start === 200)!;
    await staff.action("cancel", { id: middle.id });
    const removal = await staff.tree();
    assert.equal(removal.frames[0].root?.key.start, 200);
    assert.equal(removal.frames.at(-1)?.operation, "Deletion complete");
    assert.notEqual(removal.frames.at(-1)?.root?.key.start, 200);
  } finally {
    await host.close();
  }
});

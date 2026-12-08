import { compareScheduleKeys, RedBlackTree } from "../../src/structures/red-black-tree.ts";
import type {
  ScheduleKey,
  TreePlaybackFrame,
  TreeSnapshot,
} from "../../src/structures/red-black-tree.ts";
import type {
  AcademicScheduleBlock,
  FacilityTreeLookupView,
  FacilityTreeOperationEntry,
  Reservation,
} from "../../shared/types/index.ts";
import type { createRepositories } from "./repositories.ts";

const MAX_OPERATION_HISTORY = 20;

export interface ScheduledRecord {
  readonly kind: "reservation" | "academic";
  readonly recordId: number;
  readonly facilityId: number;
  readonly start: number;
  readonly end: number;
  readonly title?: string;
}

export function toScheduleKey(
  kind: "reservation" | "academic",
  recordId: number,
  start: number,
): ScheduleKey {
  return { start, id: `${kind}:${recordId}` };
}

export function createScheduleIndex(repositories: ReturnType<typeof createRepositories>) {
  const trees = new Map<number, RedBlackTree<ScheduleKey, ScheduledRecord>>();
  const operationLogs = new Map<number, FacilityTreeOperationEntry[]>();
  const playbackFrames = new Map<
    number,
    ReadonlyArray<TreePlaybackFrame<ScheduleKey, ScheduledRecord>>
  >();
  let sequence = 0;

  function appendLog(
    facilityId: number,
    operation: FacilityTreeOperationEntry["operation"],
    keyId: string,
    summary: string,
    steps: ReadonlyArray<string>,
  ): void {
    let list = operationLogs.get(facilityId);
    if (!list) {
      list = [];
      operationLogs.set(facilityId, list);
    }
    list.push({
      sequence: ++sequence,
      timestamp: Date.now(),
      operation,
      keyId,
      summary,
      steps: [...steps],
    });
    if (list.length > MAX_OPERATION_HISTORY) {
      list.splice(0, list.length - MAX_OPERATION_HISTORY);
    }
  }

  function ensureTree(facilityId: number): RedBlackTree<ScheduleKey, ScheduledRecord> {
    let tree = trees.get(facilityId);
    if (!tree) {
      // Enable frame capture so visualizer playback can replay rebalancing steps (O(n log n) per write).
      tree = new RedBlackTree<ScheduleKey, ScheduledRecord>(compareScheduleKeys, undefined, {
        captureFrames: true,
      });
      trees.set(facilityId, tree);
    }
    return tree;
  }

  function buildFacilityTree(facilityId: number): RedBlackTree<ScheduleKey, ScheduledRecord> {
    const tree = new RedBlackTree<ScheduleKey, ScheduledRecord>(compareScheduleKeys);
    const records: ScheduledRecord[] = [
      ...repositories.listReservations({ facilityId, status: "confirmed" }).map(item => ({
        kind: "reservation" as const,
        recordId: item.id,
        facilityId: item.facilityId,
        start: item.start,
        end: item.end,
      })),
      ...repositories.listAcademicBlocks(facilityId).map(block => ({
        kind: "academic" as const,
        recordId: block.id,
        facilityId: block.facilityId,
        start: block.start,
        end: block.end,
        title: block.title,
      })),
    ].sort((a, b) => compareScheduleKeys(
      toScheduleKey(a.kind, a.recordId, a.start),
      toScheduleKey(b.kind, b.recordId, b.start),
    ));

    const collectedSteps: string[] = [];
    let previousEnd = Number.NEGATIVE_INFINITY;
    for (const record of records) {
      if (record.start < previousEnd) {
        throw new Error(`Overlapping active schedule records detected in SQLite for facility ${facilityId}.`);
      }
      const inserted = tree.insert(
        toScheduleKey(record.kind, record.recordId, record.start),
        Object.freeze(record),
      );
      if (!inserted) {
        throw new Error(`Duplicate schedule key ${record.kind}:${record.recordId} for facility ${facilityId}.`);
      }
      collectedSteps.push(...tree.getLastOperationSteps());
      previousEnd = record.end;
    }

    if (!tree.verifyInvariants()) {
      throw new Error(`Red-Black Tree invariant check failed for facility ${facilityId}.`);
    }
    // Enable frame capture only after bulk rebuild so startup avoids O(n^2) snapshot overhead.
    tree.setCaptureFrames(true);
    trees.set(facilityId, tree);
    playbackFrames.set(
      facilityId,
      Object.freeze([{ operation: "Current tree", snapshot: tree.exportSnapshot(true) }]),
    );
    appendLog(
      facilityId,
      "rebuild",
      `facility:${facilityId}`,
      records.length === 0
        ? "Initialized empty Red-Black Tree from SQLite"
        : `Reconstructed Red-Black Tree from SQLite with ${records.length} active interval(s)`,
      collectedSteps.length > 0 ? collectedSteps : ["Tree empty; black NIL sentinel active"],
    );
    return tree;
  }

  function rebuildAll(): void {
    trees.clear();
    operationLogs.clear();
    playbackFrames.clear();
    for (const facility of repositories.listFacilities()) {
      buildFacilityTree(facility.id);
    }
  }

  function findConflict(
    facilityId: number,
    start: number,
    end: number,
    ignore?: { kind: "reservation" | "academic"; recordId: number },
  ): ScheduledRecord | undefined {
    const tree = trees.get(facilityId);
    if (!tree || tree.size === 0) return undefined;

    if (ignore) {
      // In-place edits or reschedules may overlap the replaced record, so scan the window and skip `ignore`.
      return queryWindow(facilityId, start, end).find(
        record => !(record.kind === ignore.kind && record.recordId === ignore.recordId),
      );
    }

    // Precondition: indexed intervals in this facility tree are strictly non-overlapping and half-open [start, end).
    // Because id "" sorts before "academic:*" and "reservation:*", predecessor/successor bracket `start` in O(log n).
    const probe: ScheduleKey = { start, id: "" };
    const previous = tree.predecessor(probe);
    if (previous && previous.value.end > start) return previous.value;

    const next = tree.successor(probe);
    if (next && next.value.start < end) return next.value;

    return undefined;
  }

  function queryWindow(
    facilityId: number,
    windowStart: number,
    windowEnd: number,
  ): ScheduledRecord[] {
    const tree = trees.get(facilityId);
    if (!tree || tree.size === 0 || windowEnd <= windowStart) return [];

    const items: ScheduledRecord[] = [];
    const probe: ScheduleKey = { start: windowStart, id: "" };
    const previous = tree.predecessor(probe);
    if (previous && previous.value.end > windowStart) {
      items.push(previous.value);
    }
    for (const entry of tree.rangeFrom(probe)) {
      if (entry.key.start >= windowEnd) break;
      items.push(entry.value);
    }
    return items;
  }

  function insertRecord(record: ScheduledRecord): void {
    const tree = ensureTree(record.facilityId);
    const key = toScheduleKey(record.kind, record.recordId, record.start);
    if (findConflict(record.facilityId, record.start, record.end)) {
      throw new Error(`Schedule conflict while indexing ${record.kind}:${record.recordId}.`);
    }
    const inserted = tree.insert(key, Object.freeze(record));
    if (!inserted || !tree.verifyInvariants()) {
      throw new Error(`Failed to update schedule tree for ${record.kind}:${record.recordId}.`);
    }
    playbackFrames.set(record.facilityId, tree.getLastOperationFrames());
    appendLog(
      record.facilityId,
      "insert",
      key.id,
      `Inserted ${key.id} into facility tree (size = ${tree.size})`,
      tree.getLastOperationSteps(),
    );
  }

  function removeRecord(
    kind: "reservation" | "academic",
    facilityId: number,
    recordId: number,
    start: number,
  ): void {
    const tree = trees.get(facilityId);
    if (!tree) return;
    const key = toScheduleKey(kind, recordId, start);
    const removed = tree.delete(key);
    if (!removed || !tree.verifyInvariants()) {
      buildFacilityTree(facilityId);
      return;
    }
    playbackFrames.set(facilityId, tree.getLastOperationFrames());
    appendLog(
      facilityId,
      "delete",
      key.id,
      `Deleted ${key.id} from facility tree (size = ${tree.size})`,
      tree.getLastOperationSteps(),
    );
  }

  function replaceRecord(previous: ScheduledRecord, next: ScheduledRecord): void {
    const sameFacility = previous.facilityId === next.facilityId;
    if (
      findConflict(
        next.facilityId,
        next.start,
        next.end,
        sameFacility ? { kind: previous.kind, recordId: previous.recordId } : undefined,
      )
    ) {
      throw new Error(`Schedule conflict while replacing ${previous.kind}:${previous.recordId}.`);
    }

    if (!sameFacility) {
      removeRecord(previous.kind, previous.facilityId, previous.recordId, previous.start);
      insertRecord(next);
      return;
    }

    const tree = ensureTree(next.facilityId);
    const prevKey = toScheduleKey(previous.kind, previous.recordId, previous.start);
    const nextKey = toScheduleKey(next.kind, next.recordId, next.start);

    const removed = tree.delete(prevKey);
    const deleteFrames = tree.getLastOperationFrames();
    const deleteSteps = tree.getLastOperationSteps();
    const inserted = tree.insert(nextKey, Object.freeze(next));
    const insertFrames = tree.getLastOperationFrames();
    const insertSteps = tree.getLastOperationSteps();

    if (!removed || !inserted || !tree.verifyInvariants()) {
      throw new Error(`Failed to replace ${prevKey.id} with ${nextKey.id} in schedule tree.`);
    }

    playbackFrames.set(
      next.facilityId,
      Object.freeze([...deleteFrames, ...insertFrames.slice(1)]),
    );
    appendLog(
      next.facilityId,
      "rebuild",
      nextKey.id,
      `Replaced ${prevKey.id} with ${nextKey.id} in facility tree (size = ${tree.size})`,
      [...deleteSteps, ...insertSteps],
    );
  }

  function exportFacilitySnapshot(facilityId: number): {
    snapshot: TreeSnapshot<ScheduleKey, ScheduledRecord>;
    operations: FacilityTreeOperationEntry[];
    playbackFrames: ReadonlyArray<TreePlaybackFrame<ScheduleKey, ScheduledRecord>>;
  } {
    const tree = ensureTree(facilityId);
    const snapshot = tree.exportSnapshot();
    const history = operationLogs.get(facilityId) ?? [];
    const frames = playbackFrames.get(facilityId);
    return {
      snapshot,
      operations: [...history].reverse(),
      playbackFrames:
        frames && frames.length > 0
          ? frames
          : Object.freeze([{ operation: "Current tree", snapshot }]),
    };
  }

  function inspectProbe(
    facilityId: number,
    probeStart: number,
    probeEnd: number,
  ): FacilityTreeLookupView {
    const tree = ensureTree(facilityId);
    const probe: ScheduleKey = { start: probeStart, id: "" };
    const previous = tree.predecessor(probe);
    const next = tree.successor(probe);
    const lower = tree.lowerBound(probe);
    const conflict = findConflict(facilityId, probeStart, probeEnd);

    return {
      facilityId,
      probeStart,
      probeEnd,
      predecessorId: previous?.key.id ?? null,
      successorId: next?.key.id ?? null,
      lowerBoundId: lower?.key.id ?? null,
      conflictId: conflict ? `${conflict.kind}:${conflict.recordId}` : null,
      available: !conflict,
    };
  }

  rebuildAll();

  return {
    findConflict,
    queryWindow,
    exportFacilitySnapshot,
    inspectProbe,
    registerFacility(facilityId: number): void {
      buildFacilityTree(facilityId);
    },
    insertConfirmedReservation(reservation: Reservation): void {
      insertRecord({
        kind: "reservation",
        recordId: reservation.id,
        facilityId: reservation.facilityId,
        start: reservation.start,
        end: reservation.end,
      });
    },
    removeConfirmedReservation(reservation: Pick<Reservation, "id" | "facilityId" | "start">): void {
      removeRecord("reservation", reservation.facilityId, reservation.id, reservation.start);
    },
    insertAcademicBlock(block: AcademicScheduleBlock): void {
      insertRecord({
        kind: "academic",
        recordId: block.id,
        facilityId: block.facilityId,
        start: block.start,
        end: block.end,
        title: block.title,
      });
    },
    removeAcademicBlock(block: Pick<AcademicScheduleBlock, "id" | "facilityId" | "start">): void {
      removeRecord("academic", block.facilityId, block.id, block.start);
    },
    replaceConfirmedReservation(previous: Reservation, next: Reservation): void {
      replaceRecord(
        {
          kind: "reservation",
          recordId: previous.id,
          facilityId: previous.facilityId,
          start: previous.start,
          end: previous.end,
        },
        {
          kind: "reservation",
          recordId: next.id,
          facilityId: next.facilityId,
          start: next.start,
          end: next.end,
        },
      );
    },
    replaceAcademicBlock(previous: AcademicScheduleBlock, next: AcademicScheduleBlock): void {
      replaceRecord(
        {
          kind: "academic",
          recordId: previous.id,
          facilityId: previous.facilityId,
          start: previous.start,
          end: previous.end,
          title: previous.title,
        },
        {
          kind: "academic",
          recordId: next.id,
          facilityId: next.facilityId,
          start: next.start,
          end: next.end,
          title: next.title,
        },
      );
    },
    rebuildFacility: (facilityId: number) => {
      buildFacilityTree(facilityId);
    },
    rebuildAll,
    hasReservation(facilityId: number, reservationId: number, start: number): boolean {
      return Boolean(trees.get(facilityId)?.search(toScheduleKey("reservation", reservationId, start)));
    },
    hasAcademicBlock(facilityId: number, blockId: number, start: number): boolean {
      return Boolean(trees.get(facilityId)?.search(toScheduleKey("academic", blockId, start)));
    },
    getFacilityTreeSize(facilityId: number): number {
      return trees.get(facilityId)?.size ?? 0;
    },
    verifyAllInvariants(): boolean {
      for (const tree of trees.values()) {
        if (!tree.verifyInvariants()) return false;
      }
      return true;
    },
  };
}

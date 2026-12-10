import type {
  Facility,
  Reservation,
  ReservationAction,
  ReservationStatus,
  User,
} from "../../../shared/types/index.ts";
import { createReservationCard } from "../components/reservation-card.ts";
import {
  getReservations,
  rescheduleReservation,
  updateReservationStatus,
} from "../services/api.ts";
import type { ActorSession } from "../services/session.ts";
import {
  formatRoleLabel,
  formatStatusLabel,
  manilaToUtcMs,
  utcMsToManilaDateAndTime,
} from "../services/time.ts";

export interface ReservationFilterOptions {
  mine?: boolean;
  status?: ReservationStatus | "";
  facilityId?: number | "";
}

export interface ReservationsController {
  refresh(): Promise<void>;
  setFacilities(facilities: Facility[]): void;
  applyFilter(options: ReservationFilterOptions): void;
}

export async function initializeReservationsPage(
  facilitiesRequest: Promise<Facility[]>,
  session: ActorSession,
  onSummaryChange: (reservations: Reservation[]) => void,
): Promise<ReservationsController> {
  const actorBanner = document.querySelector<HTMLParagraphElement>("#reservations-actor-hint")!;
  const facilityFilter = document.querySelector<HTMLSelectElement>("#filter-facility")!;
  const statusFilter = document.querySelector<HTMLSelectElement>("#filter-status")!;
  const mineFilter = document.querySelector<HTMLInputElement>("#filter-mine")!;
  const refreshButton = document.querySelector<HTMLButtonElement>("#refresh-reservations")!;
  const feedback = document.querySelector<HTMLParagraphElement>("#reservations-status")!;
  const list = document.querySelector<HTMLUListElement>("#reservation-list")!;
  const approvalHint = document.querySelector<HTMLParagraphElement>("#approval-queue-hint")!;
  const approvalStatus = document.querySelector<HTMLParagraphElement>("#approval-queue-status")!;
  const approvalList = document.querySelector<HTMLUListElement>("#approval-queue-list")!;

  const rescheduleDialog = document.querySelector<HTMLDialogElement>("#reschedule-dialog")!;
  const rescheduleForm = document.querySelector<HTMLFormElement>("#reschedule-form")!;
  const rescheduleFacility = document.querySelector<HTMLSelectElement>("#reschedule-facility")!;
  const rescheduleDate = document.querySelector<HTMLInputElement>("#reschedule-date")!;
  const rescheduleStart = document.querySelector<HTMLInputElement>("#reschedule-start")!;
  const rescheduleEnd = document.querySelector<HTMLInputElement>("#reschedule-end")!;
  const reschedulePurpose = document.querySelector<HTMLTextAreaElement>("#reschedule-purpose")!;
  const rescheduleError = document.querySelector<HTMLParagraphElement>("#reschedule-error")!;
  const rescheduleCancel = document.querySelector<HTMLButtonElement>("#reschedule-cancel")!;

  let facilitiesById = new Map<number, Facility>();
  let latestReservations: Reservation[] = [];
  let rescheduleTargetId: number | null = null;

  function setFacilities(facilities: Facility[]): void {
    const previous = facilityFilter.value;
    const prevReschedule = rescheduleFacility.value;
    facilitiesById = new Map(facilities.map(item => [item.id, item]));
    facilityFilter.replaceChildren(
      new Option("All facilities", ""),
      ...facilities.map(item => new Option(item.name, String(item.id))),
    );
    if (facilities.some(item => String(item.id) === previous)) {
      facilityFilter.value = previous;
    }

    const activeFacilities = facilities.filter(item => item.active);
    rescheduleFacility.replaceChildren(
      ...activeFacilities.map(item => new Option(item.name, String(item.id))),
    );
    if (activeFacilities.some(item => String(item.id) === prevReschedule)) {
      rescheduleFacility.value = prevReschedule;
    }

    renderList();
  }

  try {
    setFacilities(await facilitiesRequest);
  } catch {
    // Facility filter remains at "All facilities" if initial fetch failed.
  }

  function updateActorBanner(): void {
    const actor = session.getActor();
    if (!actor) {
      actorBanner.textContent = "No demonstration user selected.";
      return;
    }
    actorBanner.textContent = actor.role === "personnel"
      ? `Acting as ${actor.name} (${formatRoleLabel(actor.role)}) — you may approve or reject pending requests and cancel approved bookings.`
      : `Acting as ${actor.name} (${formatRoleLabel(actor.role)}) — you may view schedules, reschedule approved requests, and cancel your own pending or approved requests.`;
    approvalHint.textContent = actor.role === "personnel"
      ? `Acting as ${actor.name} (Department Personnel) — review pending facility requests and reschedule proposals below.`
      : "Only Department Personnel can approve or reject pending requests.";
  }

  function openRescheduleDialog(reservation: Reservation): void {
    rescheduleTargetId = reservation.id;
    rescheduleError.textContent = "";
    const startParts = utcMsToManilaDateAndTime(reservation.start);
    const endParts = utcMsToManilaDateAndTime(reservation.end);
    rescheduleFacility.value = String(reservation.facilityId);
    rescheduleDate.value = startParts.date;
    rescheduleStart.value = startParts.time;
    rescheduleEnd.value = endParts.time;
    reschedulePurpose.value = reservation.purpose;
    rescheduleDialog.showModal();
  }

  function renderList(): void {
    const usersById = new Map<number, User>(session.getUsers().map(user => [user.id, user]));
    const actor = session.getActor();
    const selectedFacility = facilityFilter.value ? Number(facilityFilter.value) : undefined;
    const selectedStatus = (statusFilter.value || undefined) as ReservationStatus | undefined;
    const onlyMine = mineFilter.checked;
    const pendingReplacementOriginals = new Set(
      latestReservations
        .filter(item => item.status === "pending" && item.replacesReservationId !== null)
        .map(item => item.replacesReservationId!),
    );

    const filtered = latestReservations.filter(item => {
      if (selectedFacility !== undefined && item.facilityId !== selectedFacility) return false;
      if (selectedStatus !== undefined && item.status !== selectedStatus) return false;
      if (onlyMine && actor && item.userId !== actor.id) return false;
      return true;
    });

    list.replaceChildren(
      ...filtered.map(reservation =>
        createReservationCard({
          reservation,
          facility: facilitiesById.get(reservation.facilityId),
          requester: usersById.get(reservation.userId),
          actor,
          hasPendingReplacement: pendingReplacementOriginals.has(reservation.id),
          onAction: (id, action, buttons) => handleAction(id, action, buttons, feedback),
          onReschedule: openRescheduleDialog,
        }),
      ),
    );

    if (filtered.length === 0) {
      feedback.dataset.tone = "info";
      feedback.textContent = latestReservations.length === 0
        ? "No reservations have been submitted yet."
        : "No reservations match the selected filters.";
    } else if (feedback.dataset.tone === "info") {
      feedback.textContent = "";
      delete feedback.dataset.tone;
    }

    const pendingItems = latestReservations.filter(item => item.status === "pending");
    if (actor?.role === "personnel") {
      approvalList.replaceChildren(
        ...pendingItems.map(reservation =>
          createReservationCard({
            reservation,
            facility: facilitiesById.get(reservation.facilityId),
            requester: usersById.get(reservation.userId),
            actor,
            onAction: (id, action, buttons) => handleAction(id, action, buttons, approvalStatus),
          }),
        ),
      );
      if (pendingItems.length === 0) {
        approvalStatus.dataset.tone = "info";
        approvalStatus.textContent = "There are no pending requests in the approval queue.";
      } else if (approvalStatus.dataset.tone === "info") {
        approvalStatus.textContent = "";
        delete approvalStatus.dataset.tone;
      }
    } else {
      approvalList.replaceChildren();
      approvalStatus.textContent = "";
      delete approvalStatus.dataset.tone;
    }
  }

  async function handleAction(
    reservationId: number,
    action: ReservationAction,
    buttons: HTMLButtonElement[],
    targetStatus: HTMLParagraphElement = feedback,
  ): Promise<void> {
    const actor = session.getActor();
    if (!actor) return;

    for (const btn of buttons) btn.disabled = true;
    targetStatus.dataset.tone = "info";
    targetStatus.textContent = "Updating reservation status…";

    try {
      const updated = await updateReservationStatus(reservationId, {
        actorUserId: actor.id,
        action,
      });
      await refresh();
      targetStatus.dataset.tone = "success";
      targetStatus.textContent = `Reservation #${updated.id} is now ${formatStatusLabel(updated.status)}.`;
    } catch (error) {
      for (const btn of buttons) btn.disabled = false;
      targetStatus.dataset.tone = "error";
      targetStatus.textContent = error instanceof Error ? error.message : "Unable to update reservation.";
    }
  }

  async function refresh(): Promise<void> {
    try {
      latestReservations = await getReservations();
      onSummaryChange(latestReservations);
      renderList();
    } catch {
      const loadError = "Unable to load reservations. Check that the backend server is running.";
      feedback.dataset.tone = "error";
      feedback.textContent = loadError;
      if (session.getActor()?.role === "personnel") {
        approvalStatus.dataset.tone = "error";
        approvalStatus.textContent = loadError;
      }
    }
  }

  facilityFilter.addEventListener("change", renderList);
  statusFilter.addEventListener("change", renderList);
  mineFilter.addEventListener("change", renderList);
  refreshButton.addEventListener("click", () => {
    feedback.textContent = "";
    delete feedback.dataset.tone;
    void refresh();
  });

  rescheduleCancel.addEventListener("click", () => rescheduleDialog.close());

  rescheduleForm.addEventListener("submit", async event => {
    event.preventDefault();
    const actor = session.getActor();
    if (!actor || rescheduleTargetId === null) return;

    const startMs = manilaToUtcMs(rescheduleDate.value, rescheduleStart.value);
    const endMs = manilaToUtcMs(rescheduleDate.value, rescheduleEnd.value);
    if (startMs === undefined || endMs === undefined || endMs <= startMs) {
      rescheduleError.textContent = "End time must be after start time.";
      return;
    }

    const trimmedPurpose = reschedulePurpose.value.trim();
    if (!trimmedPurpose) {
      rescheduleError.textContent = "Enter a reservation purpose.";
      return;
    }

    const submitBtn = rescheduleForm.querySelector<HTMLButtonElement>("button[type='submit']")!;
    submitBtn.disabled = true;
    rescheduleError.textContent = "";

    try {
      await rescheduleReservation(rescheduleTargetId, {
        actorUserId: actor.id,
        facilityId: Number(rescheduleFacility.value),
        start: startMs,
        end: endMs,
        purpose: trimmedPurpose,
      });
      rescheduleDialog.close();
      await refresh();
      feedback.dataset.tone = "success";
      feedback.textContent = "Reschedule request submitted for approval. Your original booking remains active until approved.";
    } catch (error) {
      rescheduleError.textContent = error instanceof Error
        ? error.message
        : "Unable to submit reschedule request.";
    } finally {
      submitBtn.disabled = false;
    }
  });

  session.subscribe(() => {
    updateActorBanner();
    renderList();
  });

  function applyFilter(options: ReservationFilterOptions): void {
    if (options.mine !== undefined) mineFilter.checked = options.mine;
    if (options.status !== undefined) statusFilter.value = options.status;
    if (options.facilityId !== undefined) {
      facilityFilter.value = options.facilityId === "" ? "" : String(options.facilityId);
    }
    renderList();
  }

  await refresh();
  return { refresh, setFacilities, applyFilter };
}

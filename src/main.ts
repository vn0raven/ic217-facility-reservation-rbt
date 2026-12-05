//=============
// IMPORTS                     =================   GAMAY KAG OTIN     =====================
//=============


import "./styles.css";
import { roles, type Booking, type Facility, type Role } from "./domain.ts";
import { renderTree, type TreePlayback } from "./tree-view.ts";
import { renderRoleSelection } from "./role-selection.ts";
import { renderStudentDashboard } from "./pages/student-dashboard.ts";
//=============
// TYPES AND INTERFACES
//=============

type ScheduleItem = Pick<Booking, "id" | "facility" | "start" | "end" | "kind" | "label">;

interface State {
  role: Role | null;
  facilities: Facility[];
  bookings: Booking[];
  schedule: ScheduleItem[];
}


//=============
// DOM ELEMENTS
//=============
const roleScreen = document.querySelector<HTMLElement>("#role-screen")!;
const dashboardScreen = document.querySelector<HTMLDivElement>("#dashboard-screen")!;
const switchRoleButton = document.querySelector<HTMLButtonElement>("#switch-role")!;
const page = document.querySelector<HTMLDivElement>("#page")!;
const feedback = document.querySelector<HTMLDivElement>("#feedback")!;
const refreshButton = document.querySelector<HTMLButtonElement>("#refresh-state")!;
const role = document.querySelector<HTMLSelectElement>("#role")!;
const dialog = document.querySelector<HTMLDialogElement>("#editor")!;
const form = document.querySelector<HTMLFormElement>("#booking-form")!;
const formError = document.querySelector<HTMLParagraphElement>("#form-error")!;
const links = [...document.querySelectorAll<HTMLAnchorElement>("[data-page]")];


//=============
// CONSTANTS
//=============

const date = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila"
});

const statuses = ["pending", "approved", "rejected", "cancelled"];


//=============
// APPLICATION STATE
//=============

let activeScreen: "role-selection" | "dashboard" = "role-selection";
let state: State | undefined;
let facilityFilter = "";
let statusFilter = "";
let treeFacility = "";
let frameIndex = 0;
let renderVersion = 0;
let busy = false;
let editorAction = "request";
let editorId: string | undefined;


//=============
// ROLE INITIALIZATION
//=============

for (const name of roles) role.add(new Option(name, name));


//=============
// HTML ESCAPING
//=============

function escape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}


//=============
// API REQUEST HANDLER
//=============

async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`/api/${path}`, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : undefined);

  const result = await response.json();

  if (!response.ok) throw new Error(result.error ?? "The request failed.");

  return result as T;
}


//=============
// NOTIFICATION HANDLER
//=============

function notify(message: string, error = false): void {
  feedback.textContent = message;
  feedback.classList.toggle("error", error);
}


//=============
// FACILITY OPTIONS
//=============

function facilityOptions(selected: string, all = false): string {
  return (all ? '<option value="">All facilities</option>' : "") + (state?.facilities ?? []).map(facility =>
    `<option value="${escape(facility.id)}" ${facility.id === selected ? "selected" : ""}>${escape(facility.name)}</option>`).join("");
}


//=============
// FACILITY NAME LOOKUP
//=============

function nameOf(id: string): string {
  return escape(state?.facilities.find(facility => facility.id === id)?.name ?? id);
}


//=============
// SCHEDULE TIME FORMATTING
//=============

function interval(entry: ScheduleItem): string {
  return `${date.format(entry.start)} – ${date.format(entry.end)}`;
}


//=============
// ACTION BUTTON GENERATOR
//=============

function action(label: string, name: string, id = "", secondary = false): string {
  return `<button type="button" data-action="${name}" data-id="${escape(id)}"${secondary ? ' class="secondary"' : ""}>${label}</button>`;
}


//=============
// BOOKING TABLE
//=============

function rows(items: Booking[], queue = false): string {
  if (!items.length) return `<p class="empty">${queue ? "There are no pending requests." : "No bookings match this view."}</p>`;

  const personnel = state?.role === "Personnel";

  return `<div class="table-wrap"><table><thead><tr>
    <th scope="col">Booking</th><th scope="col">Facility and time</th><th scope="col">Status</th><th scope="col">Actions</th>
    </tr></thead><tbody>${items.map(entry => {
      const open = entry.status === "approved" || entry.status === "pending";
      const replacementPending = state?.bookings.some(item => item.replaces === entry.id && item.status === "pending");

      const buttons = queue
        ? action("Approve", "approve", entry.id) + action("Reject", "reject", entry.id, true)
        : (personnel && entry.kind === "class" && open ? action("Edit", "edit-class", entry.id) : "") +
          (!personnel && entry.status === "approved" && !replacementPending ? action("Reschedule", "reschedule", entry.id) : "") +
          (open && (!personnel || entry.status === "approved") ? action(entry.kind === "class" ? "Remove" : entry.status === "pending" ? "Withdraw" : "Cancel", "cancel", entry.id, true) : "");

      return `<tr><td><strong>${escape(entry.label)}</strong><small>${entry.kind === "class" ? "Class block" : entry.replaces ? "Reschedule request" : entry.owner}</small></td>
        <td>${nameOf(entry.facility)}<small>${interval(entry)}</small></td>
        <td><span class="status ${entry.status}">${entry.status}</span></td>
        <td><div class="actions">${buttons || "—"}</div></td></tr>`;
    }).join("")}</tbody></table></div>`;
}


//=============
// PAGE RENDERING AND NAVIGATION
//=============

async function render(moveFocus = false): Promise<void> {
  const route = location.hash.slice(1);
  const version = ++renderVersion;
  const selected = links.find(link => link.dataset.page === route) ?? links[0];
  const title = selected.textContent?.trim() || "Dashboard";

  links.forEach(link => link === selected ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current"));

  document.title = `${title} | Campus Facilities`;
  dashboardScreen.classList.toggle("student-dashboard-mode", state?.role === "Student" && selected.dataset.page === "dashboard");

  const personnel = state?.role === "Personnel";
  const heading = `<div class="page-intro"><h1 tabindex="-1">${title}</h1></div>`;

  page.setAttribute("aria-busy", "false");

  if (!state) {
    page.innerHTML = heading + '<p class="empty">Campus schedules are unavailable. <button type="button" data-action="refresh">Retry</button></p>';
    return;
  }

  switch (selected.dataset.page) {

    //=============
    // FACILITIES PAGE
    //=============

    case "facilities":
      page.innerHTML = heading + `<label class="filter">Facility <select id="facility-filter">${facilityOptions(facilityFilter, true)}</select></label>
        <div class="facility-grid">${state.facilities.filter(item => !facilityFilter || item.id === facilityFilter).map(item => {
          const entries = state!.schedule.filter(entry => entry.facility === item.id);

          return `<section class="card facility"><h2>${escape(item.name)}</h2><p>${escape(item.location)}</p>
            ${state!.role ? action(personnel ? "Add class block" : "Request this facility", personnel ? "class" : "request", item.id) : ""}
            <h3>Scheduled time · Philippine time</h3>
            ${entries.length ? `<ul class="schedule-list">${entries.map(entry =>
              `<li><strong>${escape(entry.label)}</strong><small>${interval(entry)}</small></li>`).join("")}</ul>` : "<p>No scheduled bookings.</p>"}</section>`;
        }).join("")}</div>`;
      break;


    //=============
    // RESERVATIONS PAGE
    //=============

    case "reservations":
      page.innerHTML = heading + (!state.role ? '<p class="empty">Select a demo role to see its reservations.</p>' :
        `<div class="toolbar"><label>Status <select id="status-filter"><option value="">All statuses</option>${statuses.filter(status => !personnel || status !== "pending").map(status =>
          `<option ${statusFilter === status ? "selected" : ""}>${status}</option>`).join("")}</select></label>
          ${action(personnel ? "Add class block" : "New reservation", personnel ? "class" : "request")}</div>
          ${rows(state.bookings.filter(entry => (!statusFilter || entry.status === statusFilter) &&
            (personnel ? entry.status !== "pending" : entry.kind === "reservation")))}`);
      break;


    //=============
    // APPROVAL QUEUE PAGE
    //=============

    case "approval-queue":
      page.innerHTML = heading + (personnel
        ? rows(state.bookings.filter(entry => entry.status === "pending"), true)
        : '<p class="empty">Select the Personnel demo role to review pending requests.</p>');
      break;


    //=============
    // RED-BLACK TREE VISUALIZER PAGE
    //=============

    case "tree-visualizer": {
      treeFacility ||= state.facilities[0]?.id ?? "";

      page.innerHTML = heading + `<label class="filter">Facility <select id="tree-facility">${facilityOptions(treeFacility)}</select></label>
        <div id="tree-panel" class="card" aria-busy="true"><p>Loading tree…</p></div>`;

      if (moveFocus) page.querySelector("h1")?.focus();

      const panel = page.querySelector<HTMLDivElement>("#tree-panel")!;

      try {
        const playback = await api<TreePlayback>(`tree?facility=${encodeURIComponent(treeFacility)}`);

        if (version === renderVersion) renderTree(panel, playback, frameIndex, index => { frameIndex = index; });

      } catch (error) {
        if (version === renderVersion) {
          panel.textContent = (error as Error).message;
          panel.insertAdjacentHTML("beforeend", action("Retry", "refresh", "", true));
        }
      } finally {
        panel.setAttribute("aria-busy", "false");
      }

      return;
    }


    //=============
    // DASHBOARD / OVERVIEW PAGE
    //=============

    default: {
      if (state.role === "Student") {
        page.innerHTML = renderStudentDashboard({
          facilities: state.facilities,
          bookings: state.bookings,
          schedule: state.schedule,
          now: Date.now(),
        });
        break;
      }

      const pending = state.bookings.filter(entry => entry.status === "pending").length;

      page.innerHTML = heading + `<div class="overview card-grid">
        <a class="card" href="#facilities"><h2>Facilities</h2><strong>${state.facilities.length}</strong><p>Browse campus schedules</p></a>
        <a class="card" href="#facilities"><h2>Scheduled bookings</h2><strong>${state.schedule.length}</strong><p>View facility schedules</p></a>
        ${state.role ? `<a class="card" href="#${personnel ? "approval-queue" : "reservations"}"><h2>Pending requests</h2><strong>${pending}</strong><p>${personnel ? "Review the approval queue" : "Track your requests"}</p></a>` :
          '<div class="card"><h2>Get started</h2><p>Select a demo role in the header to submit or review requests.</p></div>'}
        <a class="card" href="#tree-visualizer"><h2>Red-Black Tree Visualizer</h2><p>Inspect the schedule index for each facility</p></a>
        </div>`;
    }
  }

  if (moveFocus) page.querySelector("h1")?.focus();
}


//=============
// APPLICATION STATE REFRESH
//=============

async function refresh(moveFocus = false): Promise<void> {
  state = await api<State>("state");

  role.value = state.role ?? "";
  role.options[0].disabled = Boolean(state.role);

  document.querySelector<HTMLAnchorElement>('[data-page="approval-queue"]')!.hidden = state.role !== "Personnel";

  await render(moveFocus);
}

//=============
// ASYNCHRONOUS TASK HANDLER
//=============

async function run(work: () => Promise<void>): Promise<void> {

  if (busy) return;

  busy = true;

  refreshButton.disabled = true;
  switchRoleButton.disabled = true;
  role.disabled = true;

  page.inert = true;
  page.setAttribute("aria-busy", "true");

  try {

    await work();

  } catch (error) {

    notify((error as Error).message, true);

    role.value = state?.role ?? "";

    if (!state) await render();

  } finally {

    busy = false;

    refreshButton.disabled = false;
    switchRoleButton.disabled = false;
    role.disabled = true;

    page.inert = false;
    page.setAttribute("aria-busy", "false");
  }
}

//=============
// LOCAL DATE AND TIME CONVERSION
//=============

function localInput(timestamp: number): string {
  return new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(0, 16);
}


//=============
// BOOKING EDITOR MODAL
//=============

function openEditor(actionName: string, id: string): void {
  const entry = state?.bookings.find(item => item.id === id);

  editorAction = actionName;
  editorId = entry?.id;

  form.reset();
  formError.textContent = "";

  document.querySelector("#editor-title")!.textContent = ({
    request: "New reservation", class: "New class block",
    "edit-class": "Edit class block", reschedule: "Request a new schedule",
  })[actionName] ?? "";

  form.querySelector<HTMLSelectElement>("[name=facility]")!.innerHTML = facilityOptions(entry?.facility ?? id);

  if (entry) {
    form.querySelector<HTMLInputElement>("[name=label]")!.value = entry.label;
    form.querySelector<HTMLInputElement>("[name=start]")!.value = localInput(entry.start);
    form.querySelector<HTMLInputElement>("[name=end]")!.value = localInput(entry.end);
  }

  dialog.showModal();
}


//=============
// REFRESH BUTTON EVENT LISTENER
//=============

refreshButton.addEventListener("click", () => {
  void run(async () => {
    frameIndex = 0;
    await refresh();
    notify("Campus schedules refreshed.");
  });
});


//=============
// ROLE SELECTION PAGE
//=============

function showRoleSelection(): void {

  activeScreen = "role-selection";

  dashboardScreen.hidden = true;
  roleScreen.hidden = false;

  document.title = "Choose Role | Campus Facilities";

  renderRoleSelection(roleScreen, async selectedRole => {

    //=============
    // CREATE DEMO SESSION
    //=============

    await api("session", {
      role: selectedRole
    });


    //=============
    // RESET APPLICATION STATE
    //=============

    facilityFilter = "";
    statusFilter = "";
    treeFacility = "";
    frameIndex = 0;
    editorId = undefined;


    //=============
    // LOAD DASHBOARD DATA
    //=============

    window.history.replaceState(null, "", "#dashboard");

    await refresh();


    //=============
    // DISPLAY DASHBOARD
    //=============

    activeScreen = "dashboard";

    roleScreen.hidden = true;
    dashboardScreen.hidden = false;

    notify(`Welcome! You are using the system as ${selectedRole}.`);

    page.querySelector("h1")?.focus();
  });
}


//=============
// SWITCH ROLE EVENT LISTENER
//=============

switchRoleButton.addEventListener("click", () => {

  if (busy) return;

  if (dialog.open) dialog.close();

  showRoleSelection();
});



//=============
// PAGE FILTER EVENT LISTENER
//=============

page.addEventListener("change", event => {
  if (!(event.target instanceof HTMLSelectElement)) return;

  if (event.target.id === "facility-filter") facilityFilter = event.target.value;

  if (event.target.id === "status-filter") statusFilter = event.target.value;

  if (event.target.id === "tree-facility") {
    treeFacility = event.target.value;
    frameIndex = 0;
  }

  const field = event.target.id;

  void render().then(() => document.getElementById(field)?.focus());
});


//=============
// BOOKING ACTION EVENT LISTENER
//=============

page.addEventListener("click", event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-action]");

  if (!button || busy) return;

  const { action: name, id = "" } = button.dataset;

  if (name === "refresh") {
    void run(async () => {
      await refresh();
      notify("Campus schedules loaded.");
    });

  } else if (name && ["request", "class", "edit-class", "reschedule"].includes(name)) {
    openEditor(name, id);

  } else if (name && window.confirm(`${button.textContent?.trim() || "Update"} this booking?`)) {
    void run(async () => {
      await api("bookings", { action: name, id });

      frameIndex = 0;

      await refresh();

      notify(({ approve: "Reservation approved.", reject: "Request rejected.", cancel: "Booking closed." })[name] ?? "Booking updated.");
    });
  }
});


//=============
// CLOSE BOOKING EDITOR
//=============

document.querySelector("#close-editor")!.addEventListener("click", () => dialog.close());


//=============
// BOOKING FORM SUBMISSION
//=============

form.addEventListener("submit", async event => {
  event.preventDefault();

  const fields = new FormData(form);
  const start = Date.parse(`${fields.get("start")}:00+08:00`);
  const end = Date.parse(`${fields.get("end")}:00+08:00`);

  //=============
  // SCHEDULE VALIDATION
  //=============

  if (!(start < end)) {
    formError.textContent = "The end time must be after the start time.";
    return;
  }

  const submit = form.querySelector<HTMLButtonElement>("[type=submit]")!;

  if (submit.disabled) return;

  submit.disabled = true;
  formError.textContent = "";

  //=============
  // BOOKING REQUEST PROCESSING
  //=============

  try {
    await api("bookings", {
      action: editorAction,
      id: editorId,
      facility: fields.get("facility"),
      label: fields.get("label"),
      start,
      end
    });

    dialog.close();
    frameIndex = 0;

    notify(editorAction === "request" || editorAction === "reschedule" ? "Request submitted for approval." : "Class schedule saved.");

    await refresh();

  } catch (error) {
    if (dialog.open) formError.textContent = (error as Error).message;
    else notify((error as Error).message, true);

  } finally {
    submit.disabled = false;
  }
});

//=============
// ROUTE CHANGE EVENT LISTENER
//=============

window.addEventListener("hashchange", () => {

  if (state && activeScreen === "dashboard") {
    void render(true);
  }
});


//=============
// APPLICATION INITIALIZATION
//=============

showRoleSelection();
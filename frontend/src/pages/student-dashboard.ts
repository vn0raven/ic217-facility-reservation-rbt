import "../styles/student-dashboard.css";
import type {
  AcademicScheduleBlock,
  Facility,
  Reservation,
  User,
} from "../../../shared/types/index.ts";

export interface StudentDashboardData {
  actor: User;
  facilities: Facility[];
  reservations: Reservation[];
  academicBlocks: AcademicScheduleBlock[];
  now: number;
}

interface CampusScheduleEntry {
  facilityId: number;
  start: number;
  end: number;
  label: string;
  description: string;
}

type DashboardIcon =
  | "building"
  | "calendar"
  | "clock"
  | "check-circle"
  | "calendar-check"
  | "git-branch"
  | "arrow-right"
  | "plus-circle";

const scheduleDate = new Intl.DateTimeFormat("en-PH", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "Asia/Manila",
});

const scheduleTime = new Intl.DateTimeFormat("en-PH", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function icon(name: DashboardIcon): string {
  const paths: Record<DashboardIcon, string> = {
    building:
      '<path d="M3 21h18M5 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M9 7h2M9 11h2M9 15h2M15 7h2M15 11h2M15 15h2"/>',
    calendar:
      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    "check-circle": '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
    "calendar-check":
      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 15l2 2 4-4"/>',
    "git-branch":
      '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><path d="M6 7v10m12-10v2a4 4 0 0 1-4 4H10a4 4 0 0 0-4 4"/>',
    "arrow-right": '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    "plus-circle": '<circle cx="12" cy="12" r="9"/><path d="M12 8v8m-4-4h8"/>',
  };

  return `<svg class="student-dashboard__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
}

function facilityName(facilities: Facility[], id: number): string {
  return escapeHtml(facilities.find(facility => facility.id === id)?.name ?? `Facility #${id}`);
}

function scheduleItem(
  item: CampusScheduleEntry,
  facilities: Facility[],
): string {
  const start = new Date(item.start);
  const end = new Date(item.end);
  const dateTime = start.toISOString();
  const timeLabel = `${scheduleDate.format(start)} · ${scheduleTime.format(start)}–${scheduleTime.format(end)}`;

  return `<li class="student-dashboard__schedule-item">
    <span class="student-dashboard__schedule-icon">${icon("calendar-check")}</span>
    <span class="student-dashboard__schedule-copy">
      <strong>${escapeHtml(item.label)}</strong>
      <span>${facilityName(facilities, item.facilityId)} · ${escapeHtml(item.description)}</span>
      <time datetime="${dateTime}">${timeLabel}</time>
    </span>
  </li>`;
}

function statisticCard(
  label: string,
  value: number,
  symbol: DashboardIcon,
  destination: string,
  filterAttribute = "",
): string {
  const attr = filterAttribute ? ` data-student-filter="${filterAttribute}"` : "";
  return `<a class="student-dashboard__stat-card" href="${destination}"${attr}>
    <span class="student-dashboard__stat-icon">${icon(symbol)}</span>
    <strong>${value}</strong>
    <span class="student-dashboard__stat-label">${label}</span>
  </a>`;
}

/** Renders the student-focused portal dashboard view from live facilities, reservations, and class blocks. */
export function renderStudentDashboard(data: StudentDashboardData): string {
  const activeFacilities = data.facilities.filter(facility => facility.active).length;
  const myReservations = data.reservations.filter(
    reservation => reservation.userId === data.actor.id,
  );
  const pendingCount = myReservations.filter(
    reservation => reservation.status === "pending",
  ).length;
  const approvedCount = myReservations.filter(
    reservation => reservation.status === "confirmed",
  ).length;

  const campusScheduleEntries: CampusScheduleEntry[] = [
    ...data.reservations
      .filter(reservation => reservation.status === "confirmed" && reservation.end >= data.now)
      .map(reservation => ({
        facilityId: reservation.facilityId,
        start: reservation.start,
        end: reservation.end,
        label: reservation.purpose,
        description: "Approved reservation",
      })),
    ...data.academicBlocks
      .filter(block => block.end >= data.now)
      .map(block => ({
        facilityId: block.facilityId,
        start: block.start,
        end: block.end,
        label: block.title,
        description: "Class schedule",
      })),
  ];

  const upcomingCampusSchedule = campusScheduleEntries
    .sort((first, second) => first.start - second.start)
    .slice(0, 4);

  const upcomingMine: CampusScheduleEntry[] = myReservations
    .filter(reservation => reservation.status === "confirmed" && reservation.end >= data.now)
    .sort((first, second) => first.start - second.start)
    .slice(0, 4)
    .map(reservation => ({
      facilityId: reservation.facilityId,
      start: reservation.start,
      end: reservation.end,
      label: reservation.purpose,
      description: "Your reservation",
    }));

  const scheduleContent = upcomingCampusSchedule.length
    ? `<ul class="student-dashboard__schedule-list">${upcomingCampusSchedule
        .map(item => scheduleItem(item, data.facilities))
        .join("")}</ul>`
    : '<p class="student-dashboard__empty">There are no upcoming approved facility schedules.</p>';

  const reservationContent = upcomingMine.length
    ? `<ul class="student-dashboard__schedule-list">${upcomingMine
        .map(item => scheduleItem(item, data.facilities))
        .join("")}</ul>`
    : '<p class="student-dashboard__empty">You have no upcoming approved reservations.</p>';

  return `<div class="student-dashboard">
    <section class="student-dashboard__welcome" aria-labelledby="student-dashboard-title">
      <div class="student-dashboard__welcome-copy">
        <span class="student-dashboard__eyebrow">STUDENT PORTAL</span>
        <h1 id="student-dashboard-title" tabindex="-1">Good day, ${escapeHtml(data.actor.name)}!</h1>
        <p>Manage your campus facility reservations and schedules.</p>
      </div>
      <button class="student-dashboard__request-button" type="button" data-action="request">
        ${icon("plus-circle")}
        <span>Request a Facility</span>
      </button>
    </section>

    <section class="student-dashboard__statistics" aria-label="Reservation statistics">
      ${statisticCard("Campus Facilities", activeFacilities, "building", "#facilities")}
      ${statisticCard("My Reservations", myReservations.length, "calendar", "#reservations", "mine")}
      ${statisticCard("Pending Requests", pendingCount, "clock", "#reservations", "pending")}
      ${statisticCard("Approved Reservations", approvedCount, "check-circle", "#reservations", "confirmed")}
    </section>

    <section class="student-dashboard__panel" aria-labelledby="student-schedule-title">
      <div class="student-dashboard__panel-heading">
        <div>
          <h2 id="student-schedule-title">Facility Schedule</h2>
          <p>Upcoming approved schedules</p>
        </div>
        <a class="student-dashboard__panel-link" href="#schedule" aria-label="View all facilities and schedules">
          ${icon("calendar")}
        </a>
      </div>

      <div class="student-dashboard__schedule-columns">
        <section class="student-dashboard__schedule-section" aria-labelledby="campus-schedules-title">
          <h3 id="campus-schedules-title">Campus Schedules</h3>
          ${scheduleContent}
        </section>
        <section class="student-dashboard__schedule-section" aria-labelledby="my-upcoming-title">
          <h3 id="my-upcoming-title">Your Upcoming Reservations</h3>
          ${reservationContent}
        </section>
      </div>
    </section>

    <section class="student-dashboard__panel student-dashboard__quick-panel" aria-labelledby="student-quick-access-title">
      <div class="student-dashboard__panel-heading">
        <div>
          <h2 id="student-quick-access-title">Quick Access</h2>
          <p>Go directly to the tools you use most.</p>
        </div>
      </div>
      <div class="student-dashboard__quick-links">
        <a href="#facilities">${icon("building")}<span>Browse Facilities</span>${icon("arrow-right")}</a>
        <a href="#reservations" data-student-filter="mine">${icon("calendar")}<span>My Reservations</span>${icon("arrow-right")}</a>
        <a href="#visualizer">${icon("git-branch")}<span>Red-Black Tree</span>${icon("arrow-right")}</a>
      </div>
    </section>
  </div>`;
}

import "../styles/dashboard.css";
import { formatRoleLabel } from "../services/time.ts";
import type {
  AcademicScheduleBlock,
  Facility,
  Reservation,
  User,
} from "../../../shared/types/index.ts";

export interface DashboardData {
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

  return `<svg class="portal-dashboard__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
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

  return `<li class="portal-dashboard__schedule-item">
    <span class="portal-dashboard__schedule-icon">${icon("calendar-check")}</span>
    <span class="portal-dashboard__schedule-copy">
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
  const attr = filterAttribute ? ` data-dashboard-filter="${filterAttribute}"` : "";
  return `<a class="portal-dashboard__stat-card" href="${destination}"${attr}>
    <span class="portal-dashboard__stat-icon">${icon(symbol)}</span>
    <strong>${value}</strong>
    <span class="portal-dashboard__stat-label">${label}</span>
  </a>`;
}

export function renderDashboard(data: DashboardData): string {
  const activeFacilities = data.facilities.filter(facility => facility.active).length;
  const personnel = data.actor.role === "personnel";
  const visibleReservations = personnel ? data.reservations : data.reservations.filter(
    reservation => reservation.userId === data.actor.id,
  );
  const pendingCount = visibleReservations.filter(
    reservation => reservation.status === "pending",
  ).length;
  const approvedCount = visibleReservations.filter(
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

  const upcomingReservations: CampusScheduleEntry[] = visibleReservations
    .filter(reservation => reservation.status === "confirmed" && reservation.end >= data.now)
    .sort((first, second) => first.start - second.start)
    .slice(0, 4)
    .map(reservation => ({
      facilityId: reservation.facilityId,
      start: reservation.start,
      end: reservation.end,
      label: reservation.purpose,
      description: personnel ? "Approved reservation" : "Your reservation",
    }));

  const scheduleContent = upcomingCampusSchedule.length
    ? `<ul class="portal-dashboard__schedule-list">${upcomingCampusSchedule
        .map(item => scheduleItem(item, data.facilities))
        .join("")}</ul>`
    : '<p class="portal-dashboard__empty">There are no upcoming approved facility schedules.</p>';

  const reservationContent = upcomingReservations.length
    ? `<ul class="portal-dashboard__schedule-list">${upcomingReservations
        .map(item => scheduleItem(item, data.facilities))
        .join("")}</ul>`
    : '<p class="portal-dashboard__empty">No upcoming approved reservations.</p>';

  return `<div class="portal-dashboard">
    <section class="portal-dashboard__welcome" aria-labelledby="dashboard-title">
      <div class="portal-dashboard__welcome-copy">
        <span class="portal-dashboard__eyebrow">${formatRoleLabel(data.actor.role)} Portal</span>
        <h1 id="dashboard-title" tabindex="-1">Good day, ${escapeHtml(data.actor.name)}!</h1>
        <p>${personnel ? "Manage facility schedules and review reservation requests." : "Manage your campus facility reservations and schedules."}</p>
      </div>
      <a class="portal-dashboard__primary-action" href="${personnel ? "#approval-queue" : "#reservation"}">
        ${icon(personnel ? "calendar-check" : "plus-circle")}
        <span>${personnel ? "Review Approval Queue" : "Request a Facility"}</span>
      </a>
    </section>

    <section class="portal-dashboard__statistics" aria-label="Reservation statistics">
      ${statisticCard("Campus Facilities", activeFacilities, "building", "#facilities")}
      ${statisticCard(personnel ? "All Reservations" : "My Reservations", visibleReservations.length, "calendar", "#reservations", "all")}
      ${statisticCard("Pending Requests", pendingCount, "clock", personnel ? "#approval-queue" : "#reservations", personnel ? "" : "pending")}
      ${statisticCard("Approved Reservations", approvedCount, "check-circle", "#reservations", "confirmed")}
    </section>

    <section class="portal-dashboard__panel" aria-labelledby="dashboard-schedule-title">
      <div class="portal-dashboard__panel-heading">
        <div>
          <h2 id="dashboard-schedule-title">Facility Schedule</h2>
          <p>Upcoming approved schedules</p>
        </div>
        <a class="portal-dashboard__panel-link" href="#schedule" aria-label="View all facilities and schedules">
          ${icon("calendar")}
        </a>
      </div>

      <div class="portal-dashboard__schedule-columns">
        <section class="portal-dashboard__schedule-section" aria-labelledby="campus-schedules-title">
          <h3 id="campus-schedules-title">Campus Schedules</h3>
          ${scheduleContent}
        </section>
        <section class="portal-dashboard__schedule-section" aria-labelledby="my-upcoming-title">
          <h3 id="my-upcoming-title">${personnel ? "Upcoming Reservations" : "Your Upcoming Reservations"}</h3>
          ${reservationContent}
        </section>
      </div>
    </section>

    <section class="portal-dashboard__panel portal-dashboard__quick-panel" aria-labelledby="dashboard-quick-access-title">
      <div class="portal-dashboard__panel-heading">
        <div>
          <h2 id="dashboard-quick-access-title">Quick Access</h2>
          <p>Go directly to the tools you use most.</p>
        </div>
      </div>
      <div class="portal-dashboard__quick-links">
        <a href="#facilities">${icon("building")}<span>Browse Facilities</span>${icon("arrow-right")}</a>
        <a href="#reservations" data-dashboard-filter="all">${icon("calendar")}<span>${personnel ? "All Reservations" : "My Reservations"}</span>${icon("arrow-right")}</a>
        <a href="#visualizer">${icon("git-branch")}<span>Red-Black Tree</span>${icon("arrow-right")}</a>
      </div>
    </section>
  </div>`;
}

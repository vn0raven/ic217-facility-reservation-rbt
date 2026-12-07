import type {
  AcademicScheduleBlock,
  Facility,
  Reservation,
} from "../../shared/types/index.ts";
import { initializeBookingCalendar } from "./components/booking-calendar.ts";
import { initializeFacilitiesPage } from "./pages/facilities.ts";
import { initializeReservationForm } from "./pages/reservation.ts";
import type { ReservationFormController } from "./pages/reservation.ts";
import { initializeReservationsPage } from "./pages/reservations.ts";
import type { ReservationsController } from "./pages/reservations.ts";
import { renderRoleSelection } from "./pages/role-selection.ts";
import { initializeSchedulePage } from "./pages/schedule.ts";
import type { ScheduleController } from "./pages/schedule.ts";
import { renderDashboard } from "./pages/dashboard.ts";
import { initializeVisualizerPage } from "./pages/visualizer.ts";
import type { VisualizerController } from "./pages/visualizer.ts";
import { getFacilities, getHealth, getUsers } from "./services/api.ts";
import { initializeActorSelector } from "./services/session.ts";
import "./style.css";

const roleScreen = document.querySelector<HTMLElement>("#role-screen")!;
const dashboardScreen = document.querySelector<HTMLDivElement>("#dashboard-screen")!;
const switchRoleButton = document.querySelector<HTMLButtonElement>("#switch-role")!;
const dashboardView = document.querySelector<HTMLDivElement>("#dashboard-view")!;
const pages = document.querySelectorAll<HTMLElement>("#dashboard-screen main > section");
const links = document.querySelectorAll<HTMLAnchorElement>(".navigation a");
const approvalQueueLink = document.querySelector<HTMLAnchorElement>(
  '.navigation a[data-page="approval-queue"]',
)!;

const apiStatus = document.querySelector<HTMLElement>("#api-status")!;

let activeScreen: "role-selection" | "dashboard" = "role-selection";
let latestFacilities: Facility[] = [];
let latestReservations: Reservation[] = [];
let latestAcademicBlocks: AcademicScheduleBlock[] = [];

function getActivePage(): HTMLElement {
  const requested = location.hash.slice(1);
  return Array.from(pages).find(page => page.id === requested) ?? pages[0];
}

function updatePage(): HTMLElement {
  const activePage = getActivePage();
  for (const page of pages) page.hidden = page !== activePage;

  let activeLabel = "Dashboard";
  for (const link of links) {
    const current = link.hash === `#${activePage.id}`;
    if (current) {
      link.setAttribute("aria-current", "page");
      activeLabel = link.textContent?.trim() || activeLabel;
    } else {
      link.removeAttribute("aria-current");
    }
  }

  if (activeScreen === "dashboard") {
    document.title = activePage.id === "dashboard"
      ? "Campus Facility Reservations"
      : `${activeLabel} | Campus Facility Reservations`;
  }

  return activePage;
}

window.addEventListener("hashchange", () => {
  if (activeScreen === "dashboard") updatePage();
});

void getHealth().then(
  () => {
    apiStatus.textContent = "API connected";
    delete apiStatus.dataset.tone;
  },
  () => {
    apiStatus.textContent = "API unavailable";
    apiStatus.dataset.tone = "error";
  },
);

const facilitiesRequest = getFacilities();
const usersRequest = getUsers();

void (async () => {
  const session = await initializeActorSelector(usersRequest);
  const bookingCalendar = initializeBookingCalendar();

  function refreshBookingCalendar(): void {
    const actor = session.getActor();
    bookingCalendar.update(
      latestReservations.filter(item => item.userId === actor?.id),
      latestFacilities,
    );
  }

  let reservationsController: ReservationsController | undefined;
  let scheduleController: ScheduleController | undefined;
  let reservationFormController: ReservationFormController | undefined;
  let visualizerController: VisualizerController | undefined;

  function renderDashboardView(): void {
    const actor = session.getActor();
    dashboardScreen.dataset.roleTheme = actor?.role ?? "student";
    const isPersonnel = actor?.role === "personnel";

    approvalQueueLink.hidden = !isPersonnel;
    if (!isPersonnel && location.hash === "#approval-queue") {
      location.hash = "#dashboard";
    }


    if (actor) {
      dashboardView.innerHTML = renderDashboard({
        actor,
        facilities: latestFacilities,
        reservations: latestReservations,
        academicBlocks: latestAcademicBlocks,
        now: Date.now(),
      });
    } else {
      dashboardView.innerHTML = "";
    }
  }

  function showDashboard(resetToDashboard = false): void {
    activeScreen = "dashboard";
    roleScreen.hidden = true;
    dashboardScreen.hidden = false;

    if (resetToDashboard && location.hash !== "#dashboard") {
      location.hash = "#dashboard";
    }

    const activePage = updatePage();
    renderDashboardView();

    const heading = activePage.id === "dashboard"
      ? dashboardView.querySelector<HTMLElement>("#dashboard-title")
      : activePage.querySelector<HTMLElement>("h1");
    heading?.focus();
  }

  function showRoleSelection(): void {
    activeScreen = "role-selection";
    dashboardScreen.hidden = true;
    roleScreen.hidden = false;
    document.title = "Choose Role | Campus Facility Reservations";

    renderRoleSelection(roleScreen, async selectedRole => {
      await session.selectRole(selectedRole);
      reservationsController?.applyFilter({ mine: false, status: "", facilityId: "" });
      showDashboard(true);
    });
  }

  dashboardView.addEventListener("click", event => {
    const target = event.target as HTMLElement;
    const filterLink = target.closest<HTMLAnchorElement>("a[data-dashboard-filter]");
    if (!filterLink) return;

    const status = filterLink.dataset.dashboardFilter;
    reservationsController?.applyFilter({
      mine: session.getActor()?.role !== "personnel",
      status: status === "pending" || status === "confirmed" ? status : "",
      facilityId: "",
    });
  });

  switchRoleButton.addEventListener("click", () => {
    session.clearRoleSelection();
    showRoleSelection();
  });

  session.subscribe(() => {
    refreshBookingCalendar();
    renderDashboardView();
  });

  if (session.hasConfirmedRole()) {
    showDashboard(false);
  } else {
    showRoleSelection();
  }

  await initializeFacilitiesPage(facilitiesRequest, session, {
    onFacilitiesChanged(facilities) {
      latestFacilities = facilities;
      refreshBookingCalendar();
      reservationsController?.setFacilities(facilities);
      scheduleController?.setFacilities(facilities);
      reservationFormController?.setFacilities(facilities);
      visualizerController?.setFacilities(facilities);
      renderDashboardView();
    },
    onInspectFacilityTree(facilityId) {
      visualizerController?.selectFacility(facilityId);
      location.hash = "#visualizer";
    },
  });

  visualizerController = await initializeVisualizerPage(facilitiesRequest);

  reservationsController = await initializeReservationsPage(
    facilitiesRequest,
    session,
    reservations => {
      latestReservations = reservations;
      refreshBookingCalendar();
      void scheduleController?.refresh();
      void visualizerController?.refresh();
      renderDashboardView();
    },
  );

  scheduleController = await initializeSchedulePage(
    facilitiesRequest,
    session,
    blocks => {
      latestAcademicBlocks = blocks;
      void visualizerController?.refresh();
      renderDashboardView();
    },
  );

  reservationFormController = await initializeReservationForm(facilitiesRequest, session, () =>
    reservationsController!.refresh(),
  );
})();

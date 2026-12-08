import type { Facility, Reservation } from "../../../shared/types/index.ts";
import { formatManilaRange, formatStatusLabel, getManilaDayBounds, todayManilaDateString } from "../services/time.ts";
import "../styles/booking-calendar.css";

const monthLabel = new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat("en-PH", { dateStyle: "full", timeZone: "UTC" });

export function initializeBookingCalendar() {
  const calendar = document.querySelector<HTMLElement>("#booking-calendar")!;
  const grid = calendar.querySelector<HTMLElement>(".booking-calendar-grid")!;
  const details = calendar.querySelector<HTMLElement>(".booking-calendar-details")!;
  const heading = calendar.querySelector<HTMLElement>("#booking-month")!;
  const dateInput = document.querySelector<HTMLInputElement>("#reservation-form #date")!;
  const dateKey = (date: Date) => date.toISOString().slice(0, 10);
  let selected = dateInput.value || todayManilaDateString();
  let month = new Date(`${selected.slice(0, 7)}-01T00:00:00Z`);
  let bookings: Reservation[] = [];
  let facilities: Facility[] = [];

  function forDay(date: string): Reservation[] {
    const { start, end } = getManilaDayBounds(date);
    return bookings.filter(item => item.start < end && start < item.end);
  }

  function render(): void {
    heading.textContent = monthLabel.format(month);
    grid.replaceChildren();
    for (const weekday of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
      const label = document.createElement("span");
      label.className = "booking-weekday";
      label.textContent = weekday;
      grid.append(label);
    }

    for (let index = 0; index < (month.getUTCDay() + 6) % 7; index++) {
      grid.append(document.createElement("span"));
    }

    const cursor = new Date(month);
    const today = todayManilaDateString();
    while (cursor.getUTCMonth() === month.getUTCMonth()) {
      const date = dateKey(cursor);
      const items = forDay(date);
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.date = date;
      button.textContent = String(cursor.getUTCDate());
      button.className = "booking-day";
      button.setAttribute("aria-pressed", String(date === selected));
      button.setAttribute("aria-label", `${dayLabel.format(cursor)}, ${items.length} ${items.length === 1 ? "booking" : "bookings"}`);
      if (date === today) button.setAttribute("aria-current", "date");
      if (items.length) {
        const marker = document.createElement("span");
        marker.className = "booking-marker";
        marker.textContent = String(items.length);
        marker.setAttribute("aria-hidden", "true");
        button.append(marker);
      }
      grid.append(button);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    details.replaceChildren();
    if (selected.slice(0, 7) !== dateKey(month).slice(0, 7)) {
      details.textContent = "Choose a day to see your bookings and set the reservation date.";
      return;
    }

    const title = document.createElement("h3");
    title.textContent = dayLabel.format(new Date(`${selected}T00:00:00Z`));
    details.append(title);
    const items = forDay(selected);
    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "No bookings for this day.";
      details.append(empty);
      return;
    }

    const list = document.createElement("ul");
    for (const item of items) {
      const row = document.createElement("li");
      const purpose = document.createElement("strong");
      const status = document.createElement("span");
      const time = document.createElement("small");
      purpose.textContent = `${item.purpose} · ${facilities.find(facility => facility.id === item.facilityId)?.name ?? `Facility #${item.facilityId}`}`;
      status.className = "booking-calendar-status";
      status.dataset.status = item.status;
      status.textContent = formatStatusLabel(item.status);
      time.textContent = formatManilaRange(item.start, item.end);
      row.append(purpose, status, time);
      list.append(row);
    }
    details.append(list);
  }

  calendar.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.dataset.month) {
      month.setUTCMonth(month.getUTCMonth() + Number(button.dataset.month));
      render();
    } else if (button.dataset.date) {
      selected = dateInput.value = button.dataset.date;
      dateInput.dispatchEvent(new Event("input", { bubbles: true }));
      grid.querySelector<HTMLButtonElement>(`[data-date="${selected}"]`)?.focus();
    }
  });

  dateInput.addEventListener("input", () => {
    if (!dateInput.value) return;
    selected = dateInput.value;
    month = new Date(`${selected.slice(0, 7)}-01T00:00:00Z`);
    render();
  });

  render();

  return {
    update(reservations: Reservation[], currentFacilities: Facility[]): void {
      bookings = reservations.filter(item => item.status === "confirmed" || item.status === "pending")
        .sort((a, b) => a.start - b.start);
      facilities = currentFacilities;
      render();
    },
  };
}

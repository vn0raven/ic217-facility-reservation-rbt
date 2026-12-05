import "../styles/role-selection.css";
import type { UserRole } from "../../../shared/types/index.ts";

interface RoleOption {
  role: UserRole;
  label: string;
  description: string;
  icon: string;
}

const ROLE_OPTIONS: ReadonlyArray<RoleOption> = [
  {
    role: "student",
    label: "Student",
    description: "Browse and reserve campus facilities.",
    icon: `<path d="m2 10 10-5 10 5-10 5-10-5Z"/>
           <path d="M6 12v5c3 3 9 3 12 0v-5"/>
           <path d="M22 10v6"/>`,
  },
  {
    role: "faculty",
    label: "Faculty",
    description: "Request facilities for academic activities.",
    icon: `<path d="M4 19V5a2 2 0 0 1 2-2h14v18H6a2 2 0 0 1-2-2Z"/>
           <path d="M4 19a2 2 0 0 1 2-2h14"/>
           <path d="M9 7h6M9 11h6"/>`,
  },
  {
    role: "visitor",
    label: "Visitor",
    description: "Explore and request campus facilities.",
    icon: `<circle cx="12" cy="8" r="4"/>
           <path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>`,
  },
  {
    role: "personnel",
    label: "Personnel",
    description: "Manage schedules and reservation requests.",
    icon: `<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/>
           <path d="m9 12 2 2 4-4"/>`,
  },
];

function icon(content: string): string {
  return `
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      ${content}
    </svg>
  `;
}

/** Renders the full-page role selection welcome screen and binds selection handlers. */
export function renderRoleSelection(
  container: HTMLElement,
  onContinue: (role: UserRole) => Promise<void>,
): void {
  let selectedOption: RoleOption | null = null;
  let submitting = false;

  container.innerHTML = `
    <div class="role-page">
      <div class="role-decoration decoration-one"></div>
      <div class="role-decoration decoration-two"></div>

      <section class="role-card" aria-labelledby="role-heading">
        <div class="role-brand">
          <div class="role-brand-icon">
            ${icon(`
              <path d="M3 21h18"/>
              <path d="M5 21V8l7-5 7 5v13"/>
              <path d="M9 21v-6h6v6"/>
              <path d="M9 9h6"/>
            `)}
          </div>
          <h2>Campus Facilities</h2>
          <p>Reservation &amp; Scheduling System</p>
        </div>

        <div class="role-divider"></div>

        <div class="role-heading">
          <span class="role-eyebrow">GET STARTED</span>
          <h1 id="role-heading">Welcome!</h1>
          <p>Select your role to access the system.</p>
        </div>

        <div class="role-grid" role="group" aria-label="Available roles">
          ${ROLE_OPTIONS.map(option => `
            <button
              type="button"
              class="role-option"
              data-role="${option.role}"
              aria-pressed="false"
            >
              <span class="role-option-icon">
                ${icon(option.icon)}
              </span>
              <span class="role-option-name">
                ${option.label}
              </span>
              <span class="role-option-description">
                ${option.description}
              </span>
              <span class="role-check" aria-hidden="true">✓</span>
            </button>
          `).join("")}
        </div>

        <p class="role-error" role="alert"></p>

        <button
          type="button"
          class="role-continue"
          disabled
        >
          <span>Select a role to continue</span>
          ${icon(`<path d="M5 12h14m-7-7 7 7-7 7"/>`)}
        </button>

        <p class="role-note">
          No account or password required.
        </p>
      </section>

      <footer class="role-footer">
        University of Southeastern Philippines
        <span>Campus Facility Reservation System</span>
      </footer>
    </div>
  `;

  const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-role]"));
  const continueButton = container.querySelector<HTMLButtonElement>(".role-continue")!;
  const continueLabel = continueButton.querySelector<HTMLSpanElement>("span")!;
  const errorMessage = container.querySelector<HTMLParagraphElement>(".role-error")!;

  for (const button of buttons) {
    button.addEventListener("click", () => {
      if (submitting) return;
      const option = ROLE_OPTIONS.find(item => item.role === button.dataset.role);
      if (!option) return;

      selectedOption = option;
      for (const item of buttons) {
        const active = item === button;
        item.classList.toggle("selected", active);
        item.setAttribute("aria-pressed", String(active));
      }

      continueButton.disabled = false;
      continueLabel.textContent = `Continue as ${option.label}`;
      errorMessage.textContent = "";
    });
  }

  continueButton.addEventListener("click", async () => {
    if (!selectedOption || submitting) return;
    submitting = true;
    continueButton.disabled = true;
    continueLabel.textContent = "Loading dashboard...";
    for (const button of buttons) button.disabled = true;
    errorMessage.textContent = "";

    try {
      await onContinue(selectedOption.role);
    } catch (error) {
      errorMessage.textContent = error instanceof Error
        ? error.message
        : "Unable to continue. Please try again.";
    } finally {
      submitting = false;
      for (const button of buttons) button.disabled = false;
      if (selectedOption) {
        continueButton.disabled = false;
        continueLabel.textContent = `Continue as ${selectedOption.label}`;
      }
    }
  });
}

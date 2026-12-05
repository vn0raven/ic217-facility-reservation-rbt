import type { User, UserRole } from "../../../shared/types/index.ts";
import { getUsers } from "./api.ts";
import { formatRoleLabel } from "./time.ts";

const STORAGE_KEY = "ic217.demoActorId";
const ROLE_CONFIRMED_KEY = "ic217.roleConfirmed";

export interface ActorSession {
  getActor(): User | undefined;
  getUsers(): ReadonlyArray<User>;
  hasConfirmedRole(): boolean;
  selectRole(role: UserRole): Promise<User>;
  clearRoleSelection(): void;
  subscribe(listener: (actor: User | undefined) => void): void;
}

export async function initializeActorSelector(
  usersRequest: Promise<User[]>,
): Promise<ActorSession> {
  const select = document.querySelector<HTMLSelectElement>("#actor-select")!;
  const listeners = new Set<(actor: User | undefined) => void>();
  let users: User[] = [];
  let activeActor: User | undefined;
  let roleConfirmed = false;

  function notify(): void {
    for (const listener of listeners) listener(activeActor);
  }

  function populateSelectOptions(list: User[]): void {
    select.replaceChildren();
    if (list.length === 0) {
      select.append(new Option("No demo users seeded", ""));
      select.disabled = true;
      return;
    }

    for (const user of list) {
      select.append(
        new Option(`${user.name} · ${formatRoleLabel(user.role)}`, String(user.id)),
      );
    }
    select.disabled = false;
  }

  function persistActor(actor: User): void {
    sessionStorage.setItem(STORAGE_KEY, String(actor.id));
    sessionStorage.setItem(ROLE_CONFIRMED_KEY, "1");
  }

  select.addEventListener("change", () => {
    const chosenId = Number(select.value);
    activeActor = users.find(user => user.id === chosenId);
    if (activeActor) {
      roleConfirmed = true;
      persistActor(activeActor);
    }
    notify();
  });

  try {
    users = await usersRequest;
    populateSelectOptions(users);
    if (users.length > 0) {
      const savedId = Number(sessionStorage.getItem(STORAGE_KEY));
      const savedUser = users.find(user => user.id === savedId);
      if (sessionStorage.getItem(ROLE_CONFIRMED_KEY) === "1" && savedUser) {
        activeActor = savedUser;
        roleConfirmed = true;
      } else {
        activeActor = users[0];
      }
      select.value = String(activeActor.id);
    }
  } catch {
    select.replaceChildren(new Option("Users unavailable", ""));
    select.disabled = true;
  }

  notify();

  return {
    getActor: () => activeActor,
    getUsers: () => users,
    hasConfirmedRole: () => roleConfirmed && activeActor !== undefined,
    async selectRole(role: UserRole): Promise<User> {
      if (users.length === 0) {
        users = await getUsers();
        populateSelectOptions(users);
      }

      if (users.length === 0) {
        throw new Error("No demo users are available. Seed demo data on the backend first.");
      }

      const matched = users.find(user => user.role === role);
      if (!matched) {
        throw new Error(`No demo account is configured for the ${formatRoleLabel(role)} role.`);
      }

      activeActor = matched;
      roleConfirmed = true;
      select.value = String(matched.id);
      persistActor(matched);
      notify();
      return matched;
    },
    clearRoleSelection(): void {
      roleConfirmed = false;
      sessionStorage.removeItem(ROLE_CONFIRMED_KEY);
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(activeActor);
    },
  };
}

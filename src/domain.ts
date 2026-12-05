export const roles = ["Student", "Faculty", "Visitor", "Personnel"] as const;
export type Role = typeof roles[number];

export interface Facility {
  id: string;
  name: string;
  location: string;
}

export interface Booking {
  id: string;
  facility: string;
  owner: Role;
  label: string;
  start: number;
  end: number;
  status: "pending" | "approved" | "rejected" | "cancelled";
  kind: "reservation" | "class";
  replaces: string | null;
}

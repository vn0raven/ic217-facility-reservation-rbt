//=============
// USER ROLES
//=============

export const roles = ["Student", "Faculty", "Visitor", "Personnel"] as const;

export type Role = typeof roles[number];


//=============
// FACILITY INTERFACE
//=============

export interface Facility {
  id: string;
  name: string;
  location: string;
}


//=============
// BOOKING INTERFACE
//=============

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
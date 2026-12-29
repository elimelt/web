// The shop's records under four arrangements: orders and groups each stored
// inside the user's record or apart from it. For each task, the records it
// touches, and which lines of them it had a use for.

export type Place = "inside" | "apart";
export type Task = "show" | "members" | "rename" | "total" | "empty";
export interface State { orders: Place; groups: Place; task: Task }

export const TASKS: { id: Task; label: string }[] = [
  { id: "show", label: "Show martin’s page" },
  { id: "members", label: "List the members of devops" },
  { id: "rename", label: "Rename devops" },
  { id: "total", label: "Add up all orders" },
  { id: "empty", label: "Create an empty group" },
];

export const USERS = [
  { id: 1, name: "martin", groups: [1, 2] },
  { id: 2, name: "priya", groups: [1] },
  { id: 3, name: "tom", groups: [2] },
];
export const ORDERS = [
  { id: 1, user: 1, cents: 2500 },
  { id: 2, user: 1, cents: 900 },
  { id: 3, user: 2, cents: 4000 },
  { id: 4, user: 3, cents: 1200 },
];
export const GROUPS = [
  { id: 1, name: "devops" },
  { id: 2, name: "dba" },
];
const DEVOPS = 1;

/** One line of a record. `used` says whether the task at hand has a use for it. */
export interface Line { text: string; used: boolean }
export interface Rec { lines: Line[]; touch: "" | "read" | "write" }
export interface Shelf { name: string; records: Rec[] }
export interface Outcome { shelves: Shelf[]; touched: number; write: boolean; possible: boolean }

export function arrange({ orders, groups, task }: State): Outcome {
  const inDevops = (u: (typeof USERS)[number]) => u.groups.includes(DEVOPS);
  const write = task === "rename" || task === "empty";
  const rec = (touched: boolean, lines: [string, boolean][]): Rec => ({
    touch: touched ? (write ? "write" : "read") : "",
    lines: lines.map(([text, used]) => ({ text, used: touched && used })),
  });
  const show = task === "show";

  const users = USERS.map((u) => {
    const touched =
      show ? u.id === 1
      : task === "members" ? inDevops(u)
      : task === "rename" ? groups === "inside" && inDevops(u)
      : task === "total" ? orders === "inside"
      : false;
    const lines: [string, boolean][] = [[`user ${u.id} ${u.name}`, show || task === "members"]];
    if (orders === "inside") for (const o of ORDERS) if (o.user === u.id) lines.push([`order ${o.id}: ${o.cents}`, show || task === "total"]);
    if (groups === "inside") for (const g of u.groups) lines.push([`group ${g} ${GROUPS[g - 1].name}`, show || ((task === "members" || task === "rename") && g === DEVOPS)]);
    return rec(touched, lines);
  });
  const shelves: Shelf[] = [{ name: "users", records: users }];

  if (orders === "apart") {
    shelves.push({
      name: "orders",
      records: ORDERS.map((o) => rec(task === "total" || (show && o.user === 1), [[`order ${o.id}, user ${o.user}: ${o.cents}`, true]])),
    });
  }
  if (groups === "apart") {
    shelves.push({
      name: "user_groups",
      records: USERS.flatMap((u) => u.groups.map((g) => rec((show && u.id === 1) || (task === "members" && g === DEVOPS), [[`user ${u.id}, group ${g}`, true]]))),
    });
    const rows = GROUPS.map((g) => rec(show || ((task === "members" || task === "rename") && g.id === DEVOPS), [[`group ${g.id} ${g.name}`, true]]));
    if (task === "empty") rows.push(rec(true, [["group 3 web", true]]));
    shelves.push({ name: "groups", records: rows });
  }

  const touched = shelves.flatMap((s) => s.records).filter((r) => r.touch).length;
  return { shelves, touched, write, possible: task !== "empty" || groups === "apart" };
}

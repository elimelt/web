// The object manager's two counts, replayed over a reader-ordered list of
// events, free of the DOM. The rules are the ones the note states: opening a
// handle adds one handle and one reference, closing a handle removes one of
// each, ObReferenceObject* adds a reference only, ObDereferenceObject removes
// one; the name goes when the handle count reaches zero unless the object is
// permanent, and the object is freed when the reference count reaches zero.
// An OBJ_PERMANENT object carries one extra reference held by the object
// manager. The test checks this against an independent Python model.

export type Actor = "A" | "B" | "K";
export type EventId = "create" | "kref" | "bopen" | "bclose" | "aclose" | "kuse" | "kderef";

export interface EventDef {
  id: EventId;
  actor: Actor;
  /** The call, as code. */
  call: string;
  /** What it does, in words. */
  what: string;
}

export const EVENTS: EventDef[] = [
  { id: "create", actor: "A", call: "CreateEvent(L\"Ready\")", what: "creates the named object" },
  { id: "kref", actor: "K", call: "ObReferenceObjectByHandle(h)", what: "takes a pointer from A's handle" },
  { id: "bopen", actor: "B", call: "OpenEvent(L\"Ready\")", what: "opens it by name" },
  { id: "bclose", actor: "B", call: "CloseHandle(h)", what: "closes B's handle" },
  { id: "aclose", actor: "A", call: "CloseHandle(h)", what: "closes A's handle" },
  { id: "kuse", actor: "K", call: "KeSetEvent(p)", what: "uses the object through its pointer" },
  { id: "kderef", actor: "K", call: "ObDereferenceObject(p)", what: "releases its reference" },
];

export const ACTOR_NAMES: Record<Actor, string> = { A: "Program A", B: "Program B", K: "Driver" };

/** Who holds a reference: a program's handle, the driver's pointer, or the object manager (permanent). */
export type Holder = "A" | "B" | "K" | "OM";

export type Status = "ok" | "fail" | "warn" | "uaf" | "over" | "none" | "off";

export interface Step {
  id: EventId;
  /** Off: the reader left this event out. */
  on: boolean;
  status: Status;
  note: string;
  /** State after the step. */
  exists: boolean;
  freed: boolean;
  named: boolean;
  handles: number;
  refs: number;
  holders: Holder[];
}

export interface Outcome {
  kind: "freed" | "leak" | "permanent" | "never" | "error";
  text: string;
}

export interface Run {
  steps: Step[];
  outcome: Outcome;
  errors: number;
}

const ALL_IDS = EVENTS.map((e) => e.id);
export const DEFAULT_ORDER: EventId[] = [...ALL_IDS];

export function def(id: EventId): EventDef {
  return EVENTS.find((e) => e.id === id)!;
}

/**
 * Replays the events in order. `off` lists events left out; `permanent` sets
 * OBJ_PERMANENT on the create.
 */
export function replay(order: EventId[], off: ReadonlySet<EventId> = new Set(), permanent = false): Run {
  let exists = false;
  let freed = false;
  let named = false;
  let handles = 0;
  let refs = 0;
  // What each actor holds: a handle (A, B) or a counted pointer (K).
  const held: Record<Holder, boolean> = { A: false, B: false, K: false, OM: false };
  let errors = 0;
  const steps: Step[] = [];

  const drop = (h: Holder | null, handle: boolean) => {
    if (handle) handles--;
    refs--;
    if (h) held[h] = false;
    if (handles === 0 && !permanent) named = false;
    if (refs === 0) {
      freed = true;
      named = false;
    }
  };

  for (const id of order) {
    let status: Status = "ok";
    let note = "";
    if (off.has(id)) {
      status = "off";
      note = "left out";
    } else {
      const alive = exists && !freed;
      switch (id) {
        case "create":
          exists = true;
          named = true;
          handles = 1;
          refs = 1;
          held.A = true;
          if (permanent) {
            refs++;
            held.OM = true;
          }
          note = permanent ? "handle 1, plus the object manager's reference" : "handle 1";
          break;
        case "bopen":
          if (alive && named) {
            handles++;
            refs++;
            held.B = true;
            note = "found by name";
          } else {
            status = "fail";
            note = "STATUS_OBJECT_NAME_NOT_FOUND";
          }
          break;
        case "aclose":
        case "bclose": {
          const who: Holder = id === "aclose" ? "A" : "B";
          if (!held[who]) {
            status = "fail";
            note = "STATUS_INVALID_HANDLE: no handle to close";
          } else if (freed) {
            // The handle table entry points at an object already freed.
            status = "uaf";
            note = "the handle's object was already freed";
            held[who] = false;
          } else {
            drop(who, true);
            note = freed ? "last reference: object freed" : handles === 0 && !named ? "last handle: name removed" : "";
          }
          break;
        }
        case "kref":
          if (!held.A) {
            status = "fail";
            note = "STATUS_INVALID_HANDLE: A holds no handle";
          } else if (freed) {
            status = "uaf";
            note = "A's handle refers to a freed object";
          } else {
            refs++;
            held.K = true;
            note = "reference count only";
          }
          break;
        case "kuse":
          if (!exists) {
            status = "fail";
            note = "no object yet";
          } else if (freed) {
            status = "uaf";
            note = "the driver's pointer refers to freed memory";
          } else if (!held.K) {
            status = "warn";
            note = "no reference held: alive only because others hold it";
          } else note = "safe: the driver holds a reference";
          break;
        case "kderef":
          if (!exists) {
            status = "fail";
            note = "no object yet";
          } else if (freed) {
            status = "uaf";
            note = "dereferences a freed object";
          } else if (!held.K) {
            status = "over";
            drop(null, false);
            note = freed ? "releases a reference it never took: object freed early" : "releases a reference it never took";
          } else {
            drop("K", false);
            note = freed ? "last reference: object freed" : "";
          }
          break;
      }
      if (status === "uaf" || status === "over") errors++;
    }
    if (status === "ok" && !note) note = "";
    const holders: Holder[] = (["A", "B", "K", "OM"] as Holder[]).filter((h) => held[h] && exists && !freed);
    steps.push({ id, on: status !== "off", status, note, exists, freed, named, handles: freed ? 0 : handles, refs: freed ? 0 : refs, holders });
  }

  let outcome: Outcome;
  const last = steps[steps.length - 1];
  const bad = steps.find((st) => st.status === "uaf" || st.status === "over");
  if (!exists) outcome = { kind: "never", text: "The object was never created." };
  else if (bad) {
    const d = def(bad.id);
    const what = bad.status === "uaf" ? "touches freed memory" : "releases a reference it never took";
    outcome = { kind: "error", text: `${ACTOR_NAMES[d.actor]}'s ${d.call} ${what}${errors > 1 ? `, and ${errors - 1} later call${errors > 2 ? "s" : ""} too` : ""}.` };
  } else if (freed) outcome = { kind: "freed", text: "Every reference was released and the object was freed." };
  else {
    const holders = last.holders.filter((h) => h !== "OM");
    if (!holders.length && held.OM)
      outcome = { kind: "permanent", text: "No handles or pointers remain; the permanent object keeps its name and memory until it is made temporary." };
    else {
      const names = holders.map((h) => (h === "K" ? "the driver's pointer" : `${ACTOR_NAMES[h as Actor]}'s handle`));
      outcome = {
        kind: "leak",
        text: `Leak: ${names.join(" and ")} ${names.length === 1 ? "is" : "are"} never released, so the object is never freed${last.named ? "" : ", and it has no name left to open it by"}.`,
      };
    }
  }
  return { steps, outcome, errors };
}

/** Moves the event at index i to index j. */
export function moveTo(order: EventId[], i: number, j: number): EventId[] {
  const next = [...order];
  const [e] = next.splice(i, 1);
  next.splice(Math.max(0, Math.min(next.length, j)), 0, e);
  return next;
}

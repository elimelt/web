// View 2 is named at second 0, and S1, the primary of view 1, is cut off from
// the view service for good. S2 and S3 hear of view 2 at seconds the reader
// sets. A server acts on the newest view it has heard of.

export const SPAN = 10;
export type Heir = "S2" | "S3";
export interface Setting {
  /** When S2, the backup of view 1, hears of view 2. */
  s2: number;
  /** When S3, which wasn't in view 1, hears of it. */
  s3: number;
  /** S1 answers reads without asking its backup. */
  alone: boolean;
}
export const START: Setting = { s2: 6, s3: 2, alone: false };

export interface Handover {
  /** S1 can finish writes, and reads if it asks, until this second. */
  oldUntil: number;
  /** S1 can answer reads until this second. */
  readsUntil: number;
  /** The new primary answers from this second. */
  newFrom: number;
}

export const handover = (heir: Heir, { s2, s3, alone }: Setting): Handover => ({
  oldUntil: s2, // the moment its backup starts to refuse
  readsUntil: alone ? SPAN : s2,
  newFrom: heir === "S2" ? s2 : s3,
});

/** Seconds with two servers taking writes; negative when for that long there was none. */
export const both = (h: Handover): number => h.oldUntil - h.newFrom;
/** Seconds in which S1 answers reads while another server takes writes. */
export const stale = (h: Handover): number => Math.max(0, h.readsUntil - h.newFrom);

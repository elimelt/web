// Two stages in a row, 100 requests per second, random arrivals, exponential
// service times: work and waiting of an average request in each stage.

export const RATE = 100;
export interface State {
  /** ms of work per request */
  api: number;
  db: number;
  /** database servers sharing one queue */
  servers: 1 | 2;
}
export const START: State = { api: 2, db: 8, servers: 1 };
/** The least work each stage can be dragged to, in ms. */
export const LEAST = { api: 0, db: 1 };

export interface Stage {
  work: number;
  wait: number;
  busy: number;
  /** requests per second it could answer at most */
  most: number;
}

/** M/M/1 and M/M/2: average time in the stage is S/(1-U) and S/(1-U²). */
export function stage(work: number, servers: 1 | 2 = 1, rate = RATE): Stage {
  const busy = (rate * work) / 1000 / servers;
  const total = work / (1 - busy ** servers);
  return { work, wait: total - work, busy, most: (1000 * servers) / work };
}

export interface Service {
  api: Stage;
  db: Stage;
  total: number;
  most: number;
  limit: "api" | "db" | "both";
}

export function service(s: State): Service {
  const api = stage(s.api);
  const db = stage(s.db, s.servers);
  return {
    api,
    db,
    total: api.work + api.wait + db.work + db.wait,
    most: Math.min(api.most, db.most),
    limit: api.most === db.most ? "both" : api.most < db.most ? "api" : "db",
  };
}

/** Keeps a dragged amount of work between the least and where it started. */
export const clamp = (which: "api" | "db", ms: number): number =>
  Math.round(Math.min(START[which], Math.max(LEAST[which], ms)) * 10) / 10;

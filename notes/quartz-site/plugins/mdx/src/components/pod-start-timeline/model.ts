// Phase arithmetic for the pod lifecycle timeline, free of the DOM. Each
// measured pod carries timestamps (ms) from one of two origins: the client's
// create request (start chain) and the container process's exit as recorded
// by containerd (exit chain). A preset turns those timestamps into contiguous
// phases; the figure draws one bar per pod and the readout quotes quantiles.

export interface Pod {
  run: number;
  i: number;
  /** start chain, ms since the create request */
  add: number; // kubelet SyncLoop ADD logged
  mounted: number; // projected service-account volume set up
  sandbox0: number; // RunPodSandbox called
  sandbox1: number; // RunPodSandbox returned
  create1: number; // CreateContainer returned
  start1: number; // StartContainer returned
  plegStart: number; // PLEG ContainerStarted logged
  running: number; // API watch delivers the container as running
  /** exit chain, ms since the process exited */
  exitPleg: number; // PLEG ContainerDied logged
  exitApi: number; // API watch delivers the container as terminated
}

export interface Phase {
  key: string;
  label: string;
  /** start and end timestamps of the phase for one pod */
  span: (p: Pod) => [number, number];
}

export interface Preset {
  title: string;
  axisMax: number;
  gridStep: number;
  phases: Phase[];
  /** optional per-row marks: [time, label] */
  marks?: (p: Pod) => [number, string][];
}

export const PRESETS: Record<string, Preset> = {
  start: {
    title: "From the create request to Running",
    axisMax: 650,
    gridStep: 100,
    phases: [
      { key: "api", label: "API server to kubelet", span: (p) => [0, p.add] },
      { key: "volume", label: "kubelet waits for volumes", span: (p) => [p.add, p.sandbox0] },
      { key: "sandbox", label: "RunPodSandbox (pause, CNI)", span: (p) => [p.sandbox0, p.sandbox1] },
      { key: "create", label: "image check, CreateContainer", span: (p) => [p.sandbox1, p.create1] },
      { key: "start", label: "StartContainer (runc)", span: (p) => [p.create1, p.start1] },
      { key: "status", label: "relist, status to API", span: (p) => [p.start1, p.running] },
    ],
    marks: (p) => [
      [p.mounted, "volume mounted"],
      [p.add + VOLUME_POLL_MS, "second volume poll"],
    ],
  },
  exit: {
    title: "From the process exit to the API",
    axisMax: 1100,
    gridStep: 200,
    phases: [
      { key: "relist", label: "waiting for the PLEG relist", span: (p) => [0, p.exitPleg] },
      { key: "report", label: "sync, status to API", span: (p) => [p.exitPleg, p.exitApi] },
    ],
  },
};

/** WaitForAttachAndMount polls every 300 ms (podAttachAndMountRetryInterval). */
export const VOLUME_POLL_MS = 300;
/** The generic PLEG's global relist period (genericPlegRelistPeriod). */
export const RELIST_MS = 1000;

export interface Segment {
  key: string;
  start: number;
  end: number;
}

export function segments(p: Pod, preset: Preset): Segment[] {
  return preset.phases.map((ph) => {
    const [start, end] = ph.span(p);
    return { key: ph.key, start, end };
  });
}

export function total(p: Pod, preset: Preset): number {
  const s = segments(p, preset);
  return s[s.length - 1].end;
}

export function select(pods: Pod[], run: number, order: "total" | "trial", preset: Preset): Pod[] {
  const rows = pods.filter((p) => run === 0 || p.run === run);
  if (order === "total") return [...rows].sort((a, b) => total(a, preset) - total(b, preset) || a.run - b.run || a.i - b.i);
  return [...rows].sort((a, b) => a.run - b.run || a.i - b.i);
}

/** Linear-interpolated quantile, the same definition as analyze.py's q(). */
export function quantile(xs: number[], p: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const k = (s.length - 1) * p;
  const f = Math.floor(k);
  const c = Math.min(f + 1, s.length - 1);
  return s[f] + (s[c] - s[f]) * (k - f);
}

export interface PhaseStat {
  key: string;
  label: string;
  p10: number;
  p50: number;
  p90: number;
}

export function phaseStats(pods: Pod[], preset: Preset): PhaseStat[] {
  return preset.phases.map((ph) => {
    const d = pods.map((p) => {
      const [a, b] = ph.span(p);
      return b - a;
    });
    return { key: ph.key, label: ph.label, p10: quantile(d, 0.1), p50: quantile(d, 0.5), p90: quantile(d, 0.9) };
  });
}

/** Kolmogorov-Smirnov distance between a sample and the uniform distribution on [0, period]. */
export function ksUniform(xs: number[], period: number): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  let d = 0;
  s.forEach((x, i) => {
    const F = Math.min(Math.max(x / period, 0), 1);
    d = Math.max(d, Math.abs((i + 1) / n - F), Math.abs(i / n - F));
  });
  return d;
}

/** Expected k-th smallest of n draws from uniform[0, period], the ramp drawn over sorted rows. */
export function uniformOrderStat(k: number, n: number, period: number): number {
  return (period * (k + 1)) / (n + 1);
}

export function fromRows(keys: string[], rows: number[][]): Pod[] {
  const ix = (k: string) => {
    const i = keys.indexOf(k);
    if (i < 0) throw new Error(`missing column ${k}`);
    return i;
  };
  const c = {
    run: ix("run"), i: ix("i"), add: ix("add"), mounted: ix("mounted"), sandbox0: ix("sandbox0"), sandbox1: ix("sandbox1"),
    create1: ix("create1"), start1: ix("start1"), plegStart: ix("pleg_start"), running: ix("running"), exitPleg: ix("exit_pleg"), exitApi: ix("exit_api"),
  };
  return rows.map((r) => ({
    run: r[c.run], i: r[c.i], add: r[c.add], mounted: r[c.mounted], sandbox0: r[c.sandbox0], sandbox1: r[c.sandbox1],
    create1: r[c.create1], start1: r[c.start1], plegStart: r[c.plegStart], running: r[c.running], exitPleg: r[c.exitPleg], exitApi: r[c.exitApi],
  }));
}

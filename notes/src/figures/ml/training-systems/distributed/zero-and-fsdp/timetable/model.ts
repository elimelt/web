// One training step of a sharded model on one GPU, as a timetable. A simulation:
// layers of equal size, one link that carries one message at a time, and a GPU
// that runs one layer at a time. Time is counted in forward passes of a layer.

export const LAYERS = 8;
/** A layer's backward pass takes twice as long as its forward pass. */
export const BACKWARD = 2;

export interface Setting {
  /** How many layers early a gather is asked for. 0: when the layer is due. */
  lead: number;
  /** Time the link needs to gather one layer; its gradients take as long. */
  gather: number;
  /** Keep every layer's weights from its forward pass to its backward pass. */
  keep: boolean;
}

export interface Visit {
  layer: number;
  back: boolean;
  /** When the gather starts and ends; equal if the weights are still here. */
  from: number;
  ready: number;
  run: number;
  end: number;
  /** When the gradients are on the link; both 0 on the way forward. */
  sendFrom: number;
  sendTo: number;
}

export interface Step {
  visits: Visit[];
  /** One entry per stay of a layer's full weights in memory. */
  stays: { layer: number; from: number; to: number }[];
  total: number;
  waiting: number;
  /** Most layers held in full at one moment, those still arriving included. */
  held: number;
}

export function simulate({ lead, gather, keep }: Setting, layers = LAYERS): Step {
  const visits: Visit[] = [
    ...Array.from({ length: layers }, (_, layer) => ({ layer, back: false })),
    ...Array.from({ length: layers }, (_, i) => ({ layer: layers - 1 - i, back: true })),
  ].map((v) => ({ ...v, from: 0, ready: 0, run: 0, end: 0, sendFrom: 0, sendTo: 0 }));
  let gpu = 0;
  let link = 0;
  let asked = 0;
  visits.forEach((v, n) => {
    for (; asked <= Math.min(n + lead, visits.length - 1); asked++) {
      const a = visits[asked];
      // The last layer turns straight round, so its weights are still here.
      const here = a.back && (keep || a.layer === layers - 1);
      a.from = here ? gpu : Math.max(link, gpu);
      a.ready = here ? gpu : a.from + gather;
      if (!here) link = a.ready;
    }
    v.run = Math.max(gpu, v.ready);
    v.end = v.run + (v.back ? BACKWARD : 1);
    gpu = v.end;
    if (v.back) {
      v.sendFrom = Math.max(link, gpu);
      link = v.sendTo = v.sendFrom + gather;
    }
  });
  const total = Math.max(gpu, link);

  const stays: Step["stays"] = [];
  for (let layer = 0; layer < layers; layer++) {
    const there = visits[layer];
    const back = visits[2 * layers - 1 - layer];
    if (keep || layer === layers - 1) stays.push({ layer, from: there.from, to: back.end });
    else stays.push({ layer, from: there.from, to: there.end }, { layer, from: back.from, to: back.end });
  }
  const held = Math.max(...stays.map((s) => stays.filter((o) => o.from <= s.from && s.from < o.to).length));
  return { visits, stays, total, waiting: total - layers * (1 + BACKWARD), held };
}

export const LEADS = [0, 1, 2, 4];
export const GATHERS = [0.5, 1, 1.5];
/** Default: gathers asked for only when a layer is due. */
export const START: Setting = { lead: 0, gather: 0.5, keep: false };
/** The longest step at this speed of the link: all its states are drawn to one scale. */
export const span = (gather: number): number => Math.max(...LEADS.map((lead) => simulate({ lead, gather, keep: false }).total));

/** "lead 1, gather 1.5, keep": what a <Try> names. Anything left out stays as it is. */
export function parse(text: string, now: Setting): Setting {
  const next = { ...now };
  for (const word of text.split(",").map((w) => w.trim())) {
    const [name, value] = word.split(" ");
    if (name === "lead" && LEADS.includes(Number(value))) next.lead = Number(value);
    else if (name === "gather" && GATHERS.includes(Number(value))) next.gather = Number(value);
    else if (name === "keep") next.keep = true;
    else if (name === "drop") next.keep = false;
    else throw new Error(`fsdp-timetable: ${word}`);
  }
  return next;
}

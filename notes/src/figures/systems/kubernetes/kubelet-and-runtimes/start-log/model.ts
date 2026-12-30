// The start of pod p5-r1-02 as the kubelet, containerd and the client saw it.
// Times are ms after the create request; log.test.ts checks each against the raw logs.

export type Kind = "work" | "waiting";

export interface Line { at: number; who: "client" | "kubelet" | "containerd"; text: string }
export interface Gap { kind: Kind; why: string }

export const LINES: Line[] = [
  { at: 0, who: "client", text: "create pod p5-r1-02" },
  { at: 3.5, who: "kubelet", text: "SyncLoop ADD" },
  { at: 234.2, who: "kubelet", text: "MountVolume.SetUp succeeded" },
  { at: 309.5, who: "containerd", text: "RunPodSandbox" },
  { at: 415.6, who: "containerd", text: "RunPodSandbox returns sandbox id f47906f7" },
  { at: 418.5, who: "containerd", text: "CreateContainer" },
  { at: 423.8, who: "containerd", text: "CreateContainer returns container id d2bfdb2f" },
  { at: 424.2, who: "containerd", text: "StartContainer d2bfdb2f" },
  { at: 462.6, who: "containerd", text: "StartContainer returns successfully" },
  { at: 464.5, who: "kubelet", text: "ContainerStarted d2bfdb2f" },
  { at: 469.4, who: "client", text: "sees the container running" },
];

/** What fills the long gaps, by the index of the line before each. */
export const GAPS: Record<number, Gap> = {
  1: { kind: "waiting", why: "The pod has one volume, a small file with its API token. A loop that runs every 100 ms puts it on a list, and another such loop needs two rounds to mount what is on the list." },
  2: { kind: "waiting", why: "The volume is mounted, but the code that starts the pod checks for it only every 300 ms. The last check was about 230 ms ago, so the next is about 70 ms away." },
  3: { kind: "work", why: "containerd makes a network namespace, has a plugin put an interface and an address in it, and starts the pod's first process." },
  7: { kind: "work", why: "runc is run twice: once to build the container, once to start its program." },
};

export const LONG = 30; // ms; shorter gaps have no explanation

export const length = (i: number): number => LINES[i + 1].at - LINES[i].at;
export const asked = (): number[] => LINES.slice(0, -1).map((_, i) => i).filter((i) => length(i) > LONG);
export const total = (kind: Kind): number => asked().filter((i) => GAPS[i].kind === kind).reduce((s, i) => s + length(i), 0);

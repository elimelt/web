export interface Point {
  kind: "in order" | "swapped" | "off";
  /** The kernel had to verify the TCP checksums itself. */
  sum: boolean;
  buffers: number;
  /** Receiving CPU time for 45 packets: median, lowest and highest of the runs. */
  us: number;
  low: number;
  high: number;
  runs: number;
}

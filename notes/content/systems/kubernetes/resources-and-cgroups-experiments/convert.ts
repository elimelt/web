// Written by the kubelet (pod) and runc (container), from millicores.
export const shares = (m: number) =>
  Math.min(262144, Math.max(2, Math.trunc((m * 1024) / 1000)));

export const podWeight = (m: number) =>
  1 + Math.trunc(((shares(m) - 2) * 9999) / 262142);

export const containerWeight = (m: number) => {
  const l = Math.log2(shares(m));
  return Math.ceil(10 ** ((l * l + 125 * l) / 612 - 7 / 34));
};

// Microseconds of CPU time per period of 100,000.
export const cpuMax = (m: number) =>
  m ? `${Math.max(1000, m * 100)} 100000` : "max 100000";

// For a Burstable pod. Bytes, on a node with `capacity` bytes.
export const oomScoreAdj = (request: number, capacity: number) =>
  Math.min(999, Math.max(3,
    1000 - Math.trunc((1000 * request) / capacity)));

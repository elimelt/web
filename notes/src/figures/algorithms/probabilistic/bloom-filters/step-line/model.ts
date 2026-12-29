// The old loop inside one 512-bit line: start anywhere, add the same step before every next probe.

export const LINE = 512;
export const PROBES = 30;

export const visited = (start: number, step: number): number[] => Array.from({ length: PROBES }, (_, i) => (start + i * step) % LINE);

export const different = (start: number, step: number): number => new Set(visited(start, step)).size;

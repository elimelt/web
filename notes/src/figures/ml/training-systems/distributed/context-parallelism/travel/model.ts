// What GPU B holds of one attention layer, and what it receives, when four
// GPUs share a sequence. A piece is one head of one GPU's tokens. 16 query
// heads; every group of 1, 2 or 4 of them shares one key and value head.

export const N = 4;
export const ME = 1;
export const QUERY_HEADS = 16;
export const SHARING = [1, 2, 4];

export type Scheme = "keys" | "heads";
export type Tensor = "Q" | "K" | "V" | "out";

/** The GPU a piece came from, or -1 where B never holds it. */
export type Pieces = number[][];

export const headsOf = (t: Tensor, sharing: number): number => (t === "Q" || t === "out" ? QUERY_HEADS : QUERY_HEADS / sharing);

export function pieces(scheme: Scheme, t: Tensor, sharing: number): Pieces {
  const heads = headsOf(t, sharing);
  return Array.from({ length: N }, (_, row) =>
    Array.from({ length: heads }, (_, h) => {
      const group = Math.floor((h * N) / heads);
      if (scheme === "keys") return t === "K" || t === "V" ? row : row === ME ? ME : -1;
      // Q, K and V arrive for B's heads. The output of B's tokens comes back from every GPU.
      if (t === "out") return row === ME ? group : group === ME ? ME : -1;
      return group === ME || row === ME ? row : -1;
    }),
  );
}

export const received = (scheme: Scheme, sharing: number): number =>
  (["Q", "K", "V", "out"] as Tensor[]).reduce((sum, t) => sum + pieces(scheme, t, sharing).flat().filter((g) => g >= 0 && g !== ME).length, 0);

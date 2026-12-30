// Orders as strings of A and B. Each transaction's own statements keep their
// order, so the only move is to swap two neighbours that belong to different ones.

export const START = "AAABBB";

export const canSwap = (order: string, i: number): boolean => i >= 0 && i + 1 < order.length && order[i] !== order[i + 1];

export const swap = (order: string, i: number): string => (canSwap(order, i) ? order.slice(0, i) + order[i + 1] + order[i] + order.slice(i + 2) : order);

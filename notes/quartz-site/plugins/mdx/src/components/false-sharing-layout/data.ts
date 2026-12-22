// Measured inputs, copied from
// notes/content/hardware/computer-architecture/multiprocessors-cache-coherence-experiments/summary.json
// (medians over 15 runs on vCPUs 2 and 3; the test checks these against that file).

/** One-way handoff of a line between the two vCPUs (pingpong.handoff.ns_per_handoff). */
export const HANDOFF_NS = 91.62;
/** lock xadd on a line already Modified in the same core (state.rmw_local_M). */
export const RMW_HIT_NS = 4.96;
/** Load of a line already Modified in the same core (state.load_local_M), used for any L1 hit. */
export const LOAD_HIT_NS = 1.59;
/**
 * Share of uninterrupted runs of 1, 2, ..., 8 and 9 or more increments by one
 * thread when two threads lock xadd one counter
 * (counter.fetch_add_2t_logged.run_length_share_1_to_9plus).
 */
export const RUN_SHARE = [0.024, 0.082, 0.688, 0.141, 0.055, 0.006, 0.001, 0.001, 0.004];
/** Load of a line moved to the L3 with cldemote (state.load_demoted), used for a fill from the shared cache. */
export const L3_NS = 56.04;
/** Accesses to a line flushed to memory (state.rmw_memory, state.load_memory), used for a cold miss. */
export const RMW_MEMORY_NS = 180.91;
export const LOAD_MEMORY_NS = 158.94;

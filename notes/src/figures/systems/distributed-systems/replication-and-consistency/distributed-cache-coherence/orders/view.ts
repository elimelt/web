import type { View } from "./render.ts";

/** The first state of each of the two figures: the order that leaves the old price, without and with tokens. */
export const initial = (tokens: boolean): View => (tokens ? { program: "token", order: "GRWDS", choices: ["token", "replica", "log"] } : { program: "plain", order: "GRWDS" });

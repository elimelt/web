import { allOrders } from "./model.ts";
import type { View } from "./render.ts";

/** How each of the two figures stands before anyone touches it. */
export const initial = (tokens: boolean): View =>
  tokens
    ? { program: "token", order: "GRWDS", seen: new Set(allOrders("token")), evidence: false, choices: ["token", "replica", "log"] }
    : { program: "plain", order: "", seen: new Set(), evidence: true };

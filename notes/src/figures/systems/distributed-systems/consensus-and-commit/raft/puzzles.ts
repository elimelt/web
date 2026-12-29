// The two starting positions, shared by the page and the tests.
import { start } from "./Logs/model.ts";

/** Three servers hold the third entry, which is committed; two hold the fourth, which is not. */
export const crash = () => start([[1, 1, 2, 2], [1, 1, 2, 2], [1, 1, 2], [1, 1], [1, 1]], 0, 2, 3, "own");
/** The paper's Figure 8 just before S1, back as leader in term 4, copies its old entry to a third server. */
export const old = () => start([[1, 2], [1, 2], [1], [1], [1, 3]], 0, 4, 1, "any");

// The build-time entry for the pruning figure: one real T5 layer pruned live
// by magnitude and by Wanda's activation-weighted score,
// with both cuts drawn over every weight of one output column.

export const tag = "PruneLab";
export { render } from "./render";

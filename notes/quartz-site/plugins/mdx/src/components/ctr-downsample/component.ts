// The build-time entry for the negative-downsampling figure: logistic regression
// trained on Open Bandit Dataset clicks with non-clicks kept at rate w, scored
// before and after the He et al. (2014) recalibration q = p / (p + (1 - p) / w).

export const tag = "CtrDownsample";
export { render } from "./render";

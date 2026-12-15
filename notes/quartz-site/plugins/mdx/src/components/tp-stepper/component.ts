// The build-time entry for the tensor-parallel MLP stepper: GeLU(X A) B split
// over t ranks, with or without sequence parallelism, forward and backward.

export const tag = "TpStepper";
export { render } from "./render";

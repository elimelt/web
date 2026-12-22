// The build-time entry for the LoRA rank figure: recorded fine-tuning runs of
// a numpy MLP, full fine-tuning against LoRA at ranks 1 to 32, and the
// singular-value spectrum of the full fine-tuning update. Static: no script.

export const tag = "LoraRank";
export { render } from "./render";

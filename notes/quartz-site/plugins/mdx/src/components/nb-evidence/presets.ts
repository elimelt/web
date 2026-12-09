// Example texts for the figure. figure_data.py lists the same strings and
// records scikit-learn's output for each, which the test compares against.

export const PRESETS: string[] = [
  "predictable with no fun",
  "a moving, beautifully acted film with a terrific score",
  "the plot is a mess and the dialogue is laughably bad",
  "not bad at all, and never boring",
  "seagal stars in this one",
  "the acting was wooden but the script was clever and the ending surprised me",
];

/** The smoothing constants the slider steps through. */
export const K_STEPS = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100];

export const MAX_CHARS = 200;

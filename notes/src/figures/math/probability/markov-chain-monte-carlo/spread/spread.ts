// Twenty plain walks over the keys of the short message, from runs.mjs. For each reading: its share by parallel
// tempering, the share in each walk, and how many independent draws would scatter as much.

export interface Reading {
  letter: string;
  read: string;
  share: number;
  worth: number;
  walks: readonly number[];
}

export const SPREAD: readonly Reading[] = [
  { letter: "k", read: "y", share: 0.826, worth: 2, walks: [0.834, 0.055, 0.834, 0.809, 0.966, 0.736, 0.734, 0.996, 0.99, 0.997, 0.998, 0.951, 1, 0.994, 0.998, 0.998, 0.76, 0.201, 0.707, 0.998] },
  { letter: "k", read: "k", share: 0.159, worth: 2, walks: [0.151, 0.944, 0.153, 0.184, 0.03, 0.183, 0.262, 0, 0, 0, 0, 0.029, 0, 0, 0, 0, 0.231, 0.797, 0.286, 0] },
  { letter: "f", read: "o", share: 0.879, worth: 34, walks: [0.937, 0.742, 0.884, 0.911, 0.943, 0.801, 0.916, 0.924, 0.888, 0.929, 0.923, 0.85, 0.971, 0.857, 0.89, 0.951, 0.878, 0.808, 0.869, 0.913] },
  { letter: "b", read: "c", share: 0.614, worth: 5, walks: [0.735, 0.021, 0.584, 0.592, 0.793, 0.528, 0.543, 0.74, 0.714, 0.709, 0.756, 0.781, 0.799, 0.715, 0.817, 0.866, 0.482, 0.157, 0.569, 0.722] },
  { letter: "l", read: "l", share: 0.804, worth: 100, walks: [0.795, 0.711, 0.806, 0.807, 0.81, 0.737, 0.783, 0.828, 0.82, 0.835, 0.849, 0.844, 0.825, 0.853, 0.833, 0.823, 0.772, 0.728, 0.81, 0.845] },
  { letter: "i", read: "i", share: 0.962, worth: 20, walks: [0.996, 0.856, 0.958, 0.983, 0.996, 0.86, 0.982, 0.975, 0.989, 0.989, 0.982, 0.996, 0.999, 0.963, 0.983, 0.993, 0.973, 0.894, 0.949, 0.994] },
  { letter: "r", read: "r", share: 0.802, worth: 49, walks: [0.82, 0.625, 0.796, 0.808, 0.829, 0.735, 0.78, 0.833, 0.823, 0.836, 0.844, 0.857, 0.833, 0.82, 0.825, 0.846, 0.778, 0.69, 0.813, 0.859] },
  { letter: "n", read: "n", share: 0.951, worth: 24, walks: [0.992, 0.853, 0.949, 0.977, 0.99, 0.856, 0.967, 0.968, 0.986, 0.977, 0.978, 0.996, 0.991, 0.945, 0.968, 0.99, 0.969, 0.878, 0.941, 0.991] },
];

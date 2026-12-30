// Where Lab 2's screenshot (992 x 409 pixels) shows what. The pixel columns were
// read from the picture; the test compares them with a run of the same bench.
export const picture = { src: "/hardware/digital-design/labs/modelsimlab2-full.png", w: 992, h: 409 };

/** The left edge of the waves, and the pixel where setting 64 of the switches starts. */
export const waves = 307;
export const start64 = 337.5;
export const perSetting = 11.47;
export const xOf = (setting: number) => start64 + (setting - 64) * perSetting;

/** Pixel columns in which a signal is 1. */
export const high = {
  d1: [[383, 394], [566, 578], [750, 762], [934, 946]],
  d2: [[337, 520]],
  led0: [[383, 394]],
};
export const cursor = 388;

/** The settings that are at least partly in the picture. */
export const visible = [64 - (start64 - waves) / perSetting, 64 + (picture.w - start64) / perSetting];

// Generated from notes/content/ml/deep-learning/neural-networks-from-scratch-experiments/
// results/figure-net.json (the test checks that the numbers match):
// a 4-4-3 ReLU network trained by export_figure.py on scikit-learn's iris data,
// the standardization fitted on its training split, and six test-set flowers.

export const MU = [5.86607142857143, 3.0392857142857137, 3.7705357142857134, 1.2098214285714286];
export const SD = [0.8566497937744523, 0.4518527718233036, 1.7858390681409158, 0.7606341229784611];
export const W1 = [[-0.2902678547181273, -0.569560147013412, 1.4908597738849152, 1.9904805567737156], [-0.4223203154300754, -0.4645971998682042, 0.9504823323103736, 0.4519850340608707], [-0.2905332125445923, -0.8374950269850819, -0.48034829881608637, -0.21857309301694813], [-1.6134648270547602, 0.6462649512075381, -1.3155811580827004, -0.9799217619042155]];
export const B1 = [-1.0838344771367965, 1.2480756249405551, 0.3963408962362419, 0.02496153161951234];
export const W2 = [[-0.708652125721002, -0.9116034065014232, -0.2549280798731882, 1.4995120364093495], [-1.4502666166061828, 1.2257069380474275, 0.22112010666772416, -0.4308534789596635], [2.3220316850876705, 0.49495080252603546, -0.6712223086376715, -0.7346933941650503]];
export const B2 = [-0.6042545797755258, 1.5189320211540267, -0.9146774413785025];

/** Row in scikit-learn's iris array (0-based), species index, measurements in cm. */
export const FLOWERS: { row: number; species: number; cm: number[] }[] = [
  { row: 134, species: 2, cm: [6.1, 2.6, 5.6, 1.4] },
  { row: 129, species: 2, cm: [7.2, 3.0, 5.8, 1.6] },
  { row: 55, species: 1, cm: [5.7, 2.8, 4.5, 1.3] },
  { row: 51, species: 1, cm: [6.4, 3.2, 4.5, 1.5] },
  { row: 0, species: 0, cm: [5.1, 3.5, 1.4, 0.2] },
  { row: 100, species: 2, cm: [6.3, 3.3, 6.0, 2.5] },
];

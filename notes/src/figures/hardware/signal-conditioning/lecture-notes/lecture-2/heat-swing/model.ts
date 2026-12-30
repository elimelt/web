// An outlet's voltage and the heat it makes in a resistor. No DOM.

export const RMS = 120;
export const PEAK = RMS * Math.SQRT2;
export const OHMS = 10;
/** Seconds for one swing there and back. */
export const PERIOD = 1 / 60;

export const volts = (t: number, peak = PEAK): number => peak * Math.cos((2 * Math.PI * t) / PERIOD);
export const watts = (t: number, peak = PEAK): number => volts(t, peak) ** 2 / OHMS;

// A signal leaves San Francisco at the speed of light. When it arrives, what
// does a clock there read that runs behind San Francisco's? Times are in µs.

/** Latitude and longitude of each city's centre, in degrees. */
export const HOME: [number, number] = [37.7749, -122.4194];
export const CITIES: { name: string; at: [number, number] }[] = [
  { name: "Oakland", at: [37.8044, -122.2712] },
  { name: "San Jose", at: [37.3382, -121.8863] },
  { name: "Sacramento", at: [38.5816, -121.4944] },
  { name: "Fresno", at: [36.7378, -119.7871] },
];
const LIGHT = 0.299792458; // km per µs

export function km([lat1, lon1]: [number, number], [lat2, lon2]: [number, number]): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export const TRIPS = CITIES.map((c) => ({ name: c.name, km: km(HOME, c.at), delay: km(HOME, c.at) / LIGHT }));
export const MAX = 1000;

/** The reading on arrival, when the signal left at a reading of 0 and the clock there is `behind`. */
export const reading = (delay: number, behind: number): number => delay - behind;
export const reach = (us: number): number => us * LIGHT;

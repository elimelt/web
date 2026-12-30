// Each user's chain of places from where they live to the top, and the query
// that looks a fixed number of places up it.

export const CHAINS: { user: string; places: string[] }[] = [
  { user: "tom", places: ["Lisbon", "Portugal", "Europe"] },
  { user: "priya", places: ["London", "England", "United Kingdom", "Europe"] },
  { user: "martin", places: ["Montmartre", "Paris", "Ile-de-France", "France", "Europe"] },
];
export const MOST = 4;

export const found = (up: number): string[] => CHAINS.filter((c) => c.places.slice(0, up + 1).includes("Europe")).map((c) => c.user);

export function sql(up: number): string {
  const lines = ["SELECT username FROM users", "JOIN places p0 ON p0.place_id = users.lives_in"];
  for (let i = 1; i <= up; i++) lines.push(`LEFT JOIN places p${i} ON p${i}.place_id = p${i - 1}.within`);
  const names = Array.from({ length: up + 1 }, (_, i) => `p${i}.name`);
  lines.push(`WHERE 'Europe' IN (${names.slice(0, 3).join(", ")}${up > 2 ? `,\n                   ${names.slice(3).join(", ")}` : ""})`);
  return lines.join("\n");
}

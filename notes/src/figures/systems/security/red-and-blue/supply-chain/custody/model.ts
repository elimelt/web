// The road from a project's source to your machine, and the stretch of it that each check covers.
// A check compares two places, so it notices a change made between them and nothing else.

export const PLACES = ["source", "build", "upload", "registry", "later"] as const;
export type Place = (typeof PLACES)[number];

export const HEADS: Record<Place, string> = {
  source: "in the source",
  build: "in the build",
  upload: "at the upload",
  registry: "at the registry",
  later: "after you locked it",
};

export interface Check { id: string; name: string; asks: string; from: Place; to: Place }

export const CHECKS: Check[] = [
  { id: "lock", name: "Lock file", asks: "Is it the file that you locked?", from: "later", to: "later" },
  { id: "signature", name: "Signature", asks: "Is it the file that was uploaded?", from: "registry", to: "later" },
  { id: "statement", name: "Build statement", asks: "Is it the file that the build made?", from: "upload", to: "later" },
  { id: "rebuild", name: "Rebuilding it elsewhere", asks: "Is it what the source gives?", from: "build", to: "later" },
  { id: "reading", name: "Reading the source", asks: "Does it do what it should?", from: "source", to: "source" },
];

const at = (p: Place): number => PLACES.indexOf(p);
export const notices = (c: Check, p: Place): boolean => at(c.from) <= at(p) && at(p) <= at(c.to);
export const isPlace = (s: string): s is Place => (PLACES as readonly string[]).includes(s);

export const STORY: Record<Place, string> = {
  source: "The change is part of the project itself. Everything after it is copied and built faithfully, so every comparison comes out equal.",
  build: "The source is clean, and the build adds something. At SolarWinds in 2020 a program on the build machine swapped one source file during the build and put it back afterwards.",
  upload: "What is uploaded isn't what the project's build made. The archive of XZ Utils in 2024 was one case, the direct release of axios in 2026 another.",
  registry: "The registry, or a mirror of it, hands out another file than the one it was given. If it did so the first time you asked, you locked the wrong file.",
  later: "The file behind a version number is exchanged after you locked it. All four comparisons end at your machine, so all four notice.",
};

// The road from a project's source to your machine, and the stretch of it that each check covers.
// A check compares two places, so it notices a change made between them and nothing else.
// npm's registry signs what it takes in; a registry that goes wrong itself could sign another file.

export const PLACES = ["source", "build", "upload", "mirror", "later"] as const;
export type Place = (typeof PLACES)[number];

export const HEADS: Record<Place, string> = {
  source: "in the source",
  build: "in the build",
  upload: "at the upload",
  mirror: "at a mirror",
  later: "after you locked it",
};

export interface Check { id: string; name: string; asks: string; from: Place; to: Place }

export const CHECKS: Check[] = [
  { id: "lock", name: "Lock file", asks: "Is it the file that you locked?", from: "later", to: "later" },
  { id: "signature", name: "Signature", asks: "Is it the file that the registry took in?", from: "mirror", to: "later" },
  { id: "statement", name: "Build statement", asks: "Is it the file that the build made?", from: "upload", to: "later" },
  { id: "rebuild", name: "Rebuilding it elsewhere", asks: "Is it what the public source gives?", from: "build", to: "later" },
  { id: "reading", name: "Reading the source", asks: "Does it do what it should?", from: "source", to: "source" },
];

const at = (p: Place): number => PLACES.indexOf(p);
export const notices = (c: Check, p: Place): boolean => at(c.from) <= at(p) && at(p) <= at(c.to);
export const isPlace = (s: string): s is Place => (PLACES as readonly string[]).includes(s);

export const STORY: Record<Place, string> = {
  source: "The change is part of the project itself. It is then built and copied faithfully, so every comparison comes out equal.",
  build: "The source is clean, and the build adds something. At SolarWinds in 2020 a program on the build machine swapped one source file during the build and put it back afterwards.",
  upload: "What is uploaded isn't what the project's build made, as with axios in 2026. The archive of XZ Utils in 2024 was a case too, for whoever rebuilt it from the public repository.",
  mirror: "A mirror or a proxy between you and the registry hands out another file. If it already did so the first time, you locked the wrong one.",
  later: "The file behind a version number is exchanged after you locked it. All four comparisons end at your machine, so all four notice.",
};

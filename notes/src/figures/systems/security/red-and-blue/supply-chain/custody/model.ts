// Five points between a project's source and the user's machine, and the range that each check covers.
// A check compares two points, so it detects a change made between them and no other.
// npm's registry signs what is uploaded to it; a compromised registry could sign another file.

export const PLACES = ["source", "build", "upload", "mirror", "later"] as const;
export type Place = (typeof PLACES)[number];

export const HEADS: Record<Place, string> = {
  source: "in the source",
  build: "in the build",
  upload: "at upload",
  mirror: "at a mirror",
  later: "after locking",
};

export interface Check { id: string; name: string; asks: string; from: Place; to: Place }

export const CHECKS: Check[] = [
  { id: "lock", name: "Lock file", asks: "same file as when it was locked", from: "later", to: "later" },
  { id: "signature", name: "Registry signature", asks: "same file as uploaded to the registry", from: "mirror", to: "later" },
  { id: "statement", name: "Provenance", asks: "same file as the build produced", from: "upload", to: "later" },
  { id: "rebuild", name: "Independent rebuild", asks: "same file as the public source gives", from: "build", to: "later" },
  { id: "reading", name: "Source review", asks: "the code does what it should", from: "source", to: "source" },
];

const at = (p: Place): number => PLACES.indexOf(p);
export const notices = (c: Check, p: Place): boolean => at(c.from) <= at(p) && at(p) <= at(c.to);
export const isPlace = (s: string): s is Place => (PLACES as readonly string[]).includes(s);

export const STORY: Record<Place, string> = {
  source: "The change is part of the project's source. The file is built and copied correctly from there, so all four comparisons match and only a review can detect it.",
  build: "The source is clean, and the build adds the change. At SolarWinds in 2020 a program on the build machine replaced one source file during the build and restored it afterwards.",
  upload: "The uploaded file isn't the one that the project's build produced. Examples are axios 1.14.1 in 2026, and the release archives of XZ Utils in 2024, which a rebuild from the public repository would have shown.",
  mirror: "A mirror or proxy between the registry and the user delivers a different file. If it did so at the first installation, the lock file holds the hash of the wrong file.",
  later: "The file behind a version number is replaced after it was locked. All four comparisons use the received file, so all four detect the change.",
};

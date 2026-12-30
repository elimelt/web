// Reads the recorded programs from disk, for tests and scripts.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { unpack } from "./programs.ts";

const file = new URL("../../../../../../../content/systems/research/design-principles/locality-principle-experiments/refs.bin.gz", import.meta.url);
export const programs = unpack(new Uint8Array(gunzipSync(readFileSync(file))));

import { readFileSync } from "node:fs";
import { TinyLlama } from "../src/lib/tiny-llama.ts";

const file = readFileSync(new URL("../static/ml/serving-systems/prefix-caching/stories260K.f16.bin", import.meta.url));
export const model = new TinyLlama(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);

import { readFileSync } from "node:fs";
import { TinyLlama } from "./tiny-llama.ts";

const file = readFileSync(new URL("../../content/ml/serving-systems/prefix-caching/stories260k.f16.bin", import.meta.url));
export const model = new TinyLlama(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);

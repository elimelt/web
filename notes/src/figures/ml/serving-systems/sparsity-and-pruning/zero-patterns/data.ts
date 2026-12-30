// Build and tests only: the recorded layer is 230 KB and never sent.
import layer from "../../../../../../content/ml/serving-systems/quantization/outlier-layer.json" with { type: "json" };
import sizes from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/prune-layer.json" with { type: "json" };
import type { Corner } from "./model.ts";

export function corner(): Corner {
  const bytes = Uint8Array.from(atob(layer.w_bf16), (ch) => ch.charCodeAt(0));
  const w = new Float32Array(Uint32Array.from(new Uint16Array(bytes.buffer), (v) => v << 16).buffer);
  const outputs = w.length / layer.n_in;
  return { score: Array.from({ length: outputs }, (_, c) => sizes.rms_f16.map((rms, j) => Math.abs(w[j * outputs + c]) * rms)) };
}

import { define, enable, part } from "../../../../../../lib/figure.ts";
import { V1, RECORD, type Value } from "../model.ts";
import { rowHtml, totals } from "./render.ts";

const LIMIT = 1n << 63n;

define("record-wire", (root) => {
  const record: Record<string, Value> = { ...RECORD };
  const box = (id: string) => part<HTMLInputElement>(root, id);
  const draw = () => {
    V1.forEach((_, i) => (part(root, `row-${i}`).innerHTML = rowHtml(i, record)));
    totals(record).forEach((n, k) => (part(root, `total-${k}`).textContent = String(n)));
  };
  const read = () => {
    for (const f of V1) {
      const el = box(f.id);
      if (f.kind === "bool") record[f.id] = el.checked;
      else if (f.kind === "string") record[f.id] = el.value;
      else {
        const s = el.value.trim().replace(/^−/, "-").replaceAll(",", "");
        const n = /^-?\d+$/.test(s) ? BigInt(s) : null;
        const ok = n !== null && n < LIMIT && n >= -LIMIT;
        // Until it is an int64 again, the last one stays on the wire.
        el.toggleAttribute("aria-invalid", !ok);
        if (ok) record[f.id] = n;
      }
    }
    draw();
  };
  root.addEventListener("input", read);
  enable(root);
  return {
    apply(state) {
      const [id, value] = state.split("=");
      const el = box(id);
      if (el.type === "checkbox") el.checked = value === "true";
      else el.value = value;
      read();
    },
  };
});

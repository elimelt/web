import { define, enable, part } from "#lib/figure.ts";
import { BYTES, SENDING } from "./model.ts";
import { rowsHtml, sendingText } from "./render.ts";

define("access-prices", (root) => {
  const g = part<HTMLInputElement>(root, "sending");
  const b = part<HTMLInputElement>(root, "bytes");
  const draw = () => {
    const sending = SENDING[Number(g.value)];
    const bytes = BYTES[Number(b.value)];
    part<HTMLOutputElement>(root, "g").value = sendingText(sending);
    part<HTMLOutputElement>(root, "b").value = `${bytes} bytes`;
    g.setAttribute("aria-valuetext", sendingText(sending));
    b.setAttribute("aria-valuetext", `${bytes} bytes`);
    part(root, "rows").innerHTML = rowsHtml(sending, bytes);
  };
  enable(root);
  g.addEventListener("input", draw);
  b.addEventListener("input", draw);
  draw();
  return {
    /** "senders,bytes" */
    apply(state) {
      const [sending, bytes] = state.split(",").map(Number);
      g.value = String(SENDING.indexOf(sending));
      b.value = String(BYTES.indexOf(bytes));
      draw();
    },
    target: () => part(root, "rows"),
  };
});

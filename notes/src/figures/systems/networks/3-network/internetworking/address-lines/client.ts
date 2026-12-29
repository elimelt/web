import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { dotted, fromOctets, octets, parseAddress } from "./model.ts";
import { answerHtml, knob, lineHtml, solve, wedge, type State } from "./render.ts";

define("address-lines", (root) => {
  const address = part<HTMLInputElement>(root, "address");
  const mine = part<HTMLInputElement>(root, "mine");
  const sliders = [...root.querySelectorAll<HTMLInputElement>("[data-line]")];

  const draw = eachFrame(() => {
    const s: State = { address: address.value, mine: mine.value };
    const { a, mine: route } = solve(s);
    part(root, "answer").innerHTML = answerHtml(s);
    address.toggleAttribute("aria-invalid", a === null);
    mine.toggleAttribute("aria-invalid", !!s.mine.trim() && !route);
    if (a === null) return; // keep the last good drawing while someone types
    octets(a).forEach((x, k) => {
      part(root, `line${k}`).innerHTML = lineHtml(s, k);
      part(root, `num${k}`).textContent = `${x}`;
      part(root, `num${k}`).setAttribute("style", knob(x));
      if (k < 3) part(root, `zoom${k}`).innerHTML = wedge(x);
      sliders[k].value = `${x}`;
      sliders[k].setAttribute("aria-valuetext", `${x}, address ${dotted(a)}`);
    });
  });

  enable(root);
  root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement;
    if (el.dataset.line) {
      const o = octets(parseAddress(address.value) ?? fromOctets(sliders.map((s) => Number(s.value))));
      o[Number(el.dataset.line)] = Number(el.value);
      address.value = o.join(".");
    }
    draw();
  });
  return {
    /** "address" or "address route"; "-" for no route of your own. */
    apply(state) {
      const [a, r] = state.split(" ");
      address.value = a;
      if (r) mine.value = r === "-" ? "" : r;
      draw();
    },
  };
});

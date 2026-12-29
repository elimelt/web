import { define, part } from "#lib/figure.ts";
import { TTLS, perQuery } from "./model.ts";

define("dns-ttl", (root) => {
  const button = part(root, "ttl");
  let i = 1;
  button.addEventListener("click", () => {
    i = (i + 1) % TTLS.length;
    const [ttl, words] = TTLS[i];
    button.textContent = words;
    button.setAttribute("aria-label", `TTL, ${words}. Press to change it.`);
    part(root, "load").textContent = perQuery(ttl).toLocaleString("en-US");
    part(root, "late").textContent = words;
  });
  return {};
});

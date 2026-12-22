// Browser side of the resolv-search-path figure: every edit to the host
// name, the search list or ndots reruns the resolver model and redraws the
// explanation, the query list and the result.

import { enableControls, frameScheduler, lookup as find } from "../../shared/dom";
import { lookup, MAX_NDOTS, MAX_SEARCH, parseSearch, type Conf } from "./model";
import { queries, result, searchInputs, why } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.resolv-search-path");
  if (!figure) return () => {};
  const { part, input, button } = find(figure);
  const host = input("host");
  const ndots = input("ndots");
  const add = button("add");

  const conf = (): Conf => ({
    ndots: Math.min(MAX_NDOTS, Math.max(0, Math.floor(Number(ndots.value) || 0))),
    search: [...figure.querySelectorAll<HTMLInputElement>('input[name="search"]')].flatMap((i) => parseSearch(i.value)),
  });

  const draw = () => {
    const c = conf();
    const l = lookup(host.value, c);
    part("why").textContent = why(host.value, c, l);
    part("queries").innerHTML = queries(l);
    part("result").textContent = result(l);
    add.disabled = c.search.length >= MAX_SEARCH;
  };
  const frame = frameScheduler(draw);

  const setDomains = (search: string[], focus: number | null) => {
    part("doms").innerHTML = searchInputs(search, false);
    if (focus !== null) {
      const inputs = figure.querySelectorAll<HTMLInputElement>('input[name="search"]');
      (inputs[Math.min(focus, inputs.length - 1)] ?? add).focus();
    }
    frame.schedule();
  };

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.name === "search") el.size = Math.max(4, el.value.length);
    frame.schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    const current = [...figure.querySelectorAll<HTMLInputElement>('input[name="search"]')].map((i) => i.value);
    if (b.name === "remove") {
      const i = Number(b.dataset.i);
      setDomains(
        current.filter((_, j) => j !== i),
        i,
      );
    } else if (b.name === "add" && current.length < MAX_SEARCH) {
      setDomains([...current, "example.com"], current.length);
      figure.querySelectorAll<HTMLInputElement>('input[name="search"]')[current.length]?.select();
    } else if (b.name === "pick") {
      host.value = b.value;
      frame.schedule();
    }
  };

  // Enter in a field would submit the form; keep the page where it is.
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.target as Element).matches("input")) event.preventDefault();
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();

  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    frame.cancel();
  };
}

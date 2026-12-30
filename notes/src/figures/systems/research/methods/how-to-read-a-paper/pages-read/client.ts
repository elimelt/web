import { define, enable } from "#lib/figure.ts";

define("pages-read", (root) => {
  enable(root);
  root.addEventListener("change", (event) => {
    root.dataset.way = (event.target as HTMLInputElement).value;
  });
  return {
    apply(state) {
      const input = root.querySelector<HTMLInputElement>(`input[value="${state}"]`);
      if (!input) return;
      input.checked = true;
      root.dataset.way = state;
    },
  };
});

// What every page does: switch theme, draw Mermaid diagrams, copy, link to a section.
const root = document.documentElement;

declare global {
  interface Window { setTheme(): void }
}
document.querySelector(".theme")!.addEventListener("click", () => {
  localStorage.setItem("theme", root.dataset.theme === "dark" ? "light" : "dark");
  // Every colour changes at once, not each after its own transition.
  root.dataset.still = "";
  window.setTheme();
  requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.still));
});
// A page from the back button, one made ready ahead of time, or one in another tab follows too.
addEventListener("pageshow", () => window.setTheme());
document.addEventListener("prerenderingchange", () => window.setTheme());
addEventListener("storage", (event) => event.key === "theme" && window.setTheme());

const diagrams = [...document.querySelectorAll<HTMLElement>("pre.mermaid")];
if (diagrams.length) {
  const sources = diagrams.map((el) => el.textContent!);
  const draw = async () => {
    const [{ default: mermaid }] = await Promise.all([import("mermaid"), document.fonts.ready]);
    const css = getComputedStyle(root);
    const v = (name: string) => css.getPropertyValue(name).trim();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "loose",
      theme: "base",
      sequence: { wrap: true, useMaxWidth: true },
      flowchart: { useMaxWidth: true },
      themeVariables: {
        darkMode: root.dataset.theme === "dark",
        fontFamily: v("--sans"),
        fontSize: "15px",
        background: v("--paper"),
        primaryColor: v("--wash"),
        primaryTextColor: v("--ink"),
        primaryBorderColor: v("--ink-3"),
        lineColor: v("--ink-3"),
        textColor: v("--ink"),
        secondaryColor: v("--paper"),
        tertiaryColor: v("--paper"),
        noteBkgColor: v("--wash"),
        noteTextColor: v("--ink"),
        noteBorderColor: v("--rule"),
        edgeLabelBackground: v("--paper"),
      },
    });
    for (const [i, el] of diagrams.entries()) {
      try {
        el.innerHTML = (await mermaid.render(`mermaid-${i}-${root.dataset.theme}`, sources[i])).svg;
        el.dataset.drawn = "";
      } catch (error) {
        console.error(error);
      }
    }
  };
  // Drawn when the first one is near the screen.
  const near = new IntersectionObserver((seen) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    near.disconnect();
    void draw();
    document.addEventListener("themechange", draw);
  }, { rootMargin: "600px" });
  diagrams.forEach((el) => near.observe(el));
}

// Copy buttons, on code a reader may want to run.
for (const pre of document.querySelectorAll<HTMLElement>("pre.astro-code[data-wrap]")) {
  const box = document.createElement("div");
  box.className = "code";
  pre.replaceWith(box);
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Copy";
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(pre.innerText);
    button.textContent = "Copied";
    setTimeout(() => (button.textContent = "Copy"), 1500);
  });
  box.append(pre, button);
}

// A link to each section, beside its heading.
for (const h of document.querySelectorAll<HTMLElement>("article > :is(h2, h3)[id]")) {
  const a = document.createElement("a");
  a.className = "anchor";
  a.href = `#${h.id}`;
  a.tabIndex = -1;
  a.setAttribute("aria-hidden", "true");
  a.textContent = "#";
  h.prepend(a);
}

// The note's own Markdown.
document.querySelector<HTMLButtonElement>("[data-copy-note]")?.addEventListener("click", async (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  const words = button.textContent;
  try {
    const r = await fetch(button.dataset.copyNote!);
    if (!r.ok) throw new Error(String(r.status));
    await navigator.clipboard.writeText(await r.text());
    button.textContent = "Copied";
  } catch {
    button.textContent = "Couldn't copy";
  }
  setTimeout(() => (button.textContent = words), 1800);
});
export {};

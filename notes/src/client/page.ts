// What every page does: switch theme, draw Mermaid diagrams.
const root = document.documentElement;

document.querySelector(".theme")!.addEventListener("click", () => {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  root.setAttribute("saved-theme", next);
  localStorage.setItem("theme", next);
  document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: next } }));
});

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

// Which heading the reader is under.
const toc = [...document.querySelectorAll<HTMLAnchorElement>(".toc a")];
if (toc.length) {
  const heads = toc.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))!);
  let frame = 0;
  const mark = () => {
    frame = 0;
    const now = heads.findLastIndex((h) => h.getBoundingClientRect().top < innerHeight * 0.3);
    toc.forEach((a, i) => (i === now ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  };
  addEventListener("scroll", () => (frame ||= requestAnimationFrame(mark)), { passive: true });
  mark();
}

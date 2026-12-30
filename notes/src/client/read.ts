// The notes opened last in this browser, for the search box. They stay on this device.
const KEY = "read";
export const read = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
};

// Folders, and pages that search leaves out, don't count.
if (document.querySelector("article[data-pagefind-body]") && !location.pathname.endsWith("/")) {
  const keep = () => localStorage.setItem(KEY, JSON.stringify([location.pathname, ...read().filter((u) => u !== location.pathname)].slice(0, 12)));
  if ((document as { prerendering?: boolean }).prerendering) document.addEventListener("prerenderingchange", keep, { once: true });
  else keep();
}

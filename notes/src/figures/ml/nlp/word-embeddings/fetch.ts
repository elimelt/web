// Loads a gzipped data file. Some servers unpack .gz files on the way, so only
// bytes that still start like gzip are unpacked here.

export async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Calls back once, when the element is about to come into view. */
export function whenNear(el: Element, then: () => void): void {
  const watch = new IntersectionObserver((seen) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    watch.disconnect();
    then();
  }, { rootMargin: "600px" });
  watch.observe(el);
}

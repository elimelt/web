// The photos: the two with video play while pointed at, and each opens large.
const links = [...document.querySelectorAll<HTMLAnchorElement>('.photos a')];
const still = matchMedia('(prefers-reduced-motion: reduce)');

function video(src: string, poster?: string): HTMLVideoElement {
  const el = document.createElement('video');
  Object.assign(el, { src, loop: true, muted: true, playsInline: true, preload: 'auto' });
  if (poster) el.poster = poster;
  return el;
}

for (const link of links) {
  const src = link.dataset.video;
  if (!src) continue;
  let playing: HTMLVideoElement | undefined;
  link.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch' || still.matches || playing) return;
    const clip = (playing = video(src));
    // The photo stays until there is a frame to show in its place.
    clip.addEventListener('playing', () => clip === playing && link.append(clip), { once: true });
    clip.play().catch(() => {});
  });
  link.addEventListener('pointerleave', () => {
    playing?.pause();
    playing?.remove();
    playing = undefined;
  });
}

const viewer = document.querySelector<HTMLDialogElement>('#viewer')!;
const stage = viewer.querySelector('.stage')!;
const caption = viewer.querySelector('p')!;
let at = 0;

function show(to: number): void {
  at = (to + links.length) % links.length;
  const link = links[at];
  const { alt } = link.querySelector('img')!;
  if (link.dataset.video) {
    const clip = video(link.dataset.video, link.href);
    clip.setAttribute('aria-label', alt);
    clip.controls = still.matches;
    if (!still.matches) clip.play().catch(() => {});
    stage.replaceChildren(clip);
  } else {
    stage.replaceChildren(Object.assign(new Image(), { src: link.href, alt }));
  }
  caption.textContent = alt;
}

links.forEach((link, i) =>
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    show(i);
    viewer.showModal();
  }),
);
viewer.addEventListener('click', (event) => {
  const { step, close } = (event.target as HTMLElement).dataset;
  if (step) show(at + Number(step));
  // Beside the picture is a way out as well.
  else if (close !== undefined || event.target === stage) viewer.close();
});
viewer.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight') show(at + 1);
  if (event.key === 'ArrowLeft') show(at - 1);
});
viewer.addEventListener('close', () => {
  stage.replaceChildren();
  links[at].focus();
});

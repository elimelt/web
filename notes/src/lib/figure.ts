// Every figure is a custom element whose build-time markup already shows a
// finished figure. define() hands the element to mount() once it is on the
// page; what mount returns can be driven from the text by a <Try> button.

export interface Handle {
  /** Puts the figure in the state a <Try do="..."> names. */
  apply?: (state: string) => void;
  /** The part of the figure to bring into view after that, when the whole is too tall. */
  target?: () => Element | null;
}

export class Figure extends HTMLElement {
  handle: Handle = {};
}

export function define(tag: string, mount: (root: HTMLElement) => Handle): void {
  if (customElements.get(tag)) return;
  customElements.define(
    tag,
    class extends Figure {
      connectedCallback() {
        this.handle = mount(this);
      }
    },
  );
}

export const part = <T extends HTMLElement = HTMLElement>(root: HTMLElement, name: string): T => {
  const el = root.querySelector<T>(`[data-part="${name}"], [name="${name}"]`);
  if (!el) throw new Error(`${root.localName} has no part ${name}`);
  return el;
};

export function enable(root: HTMLElement): void {
  for (const el of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement>("input, textarea, select, button")) el.disabled = false;
}

/** Runs draw at most once a frame, however often it is asked. */
export function eachFrame(draw: () => void): () => void {
  let frame = 0;
  return () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  };
}

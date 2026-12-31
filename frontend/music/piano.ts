const BLACK = new Set([1, 3, 6, 8, 10]);
export const isBlack = (midi: number) => BLACK.has(midi % 12);

export interface PianoHands {
  down(midi: number, velocity: number): void;
  up(midi: number): void;
  /** Whether a finger that slides over this key sounds it. */
  fits(midi: number): boolean;
  /** Whether the key is a voice of the chord that sounds, and can be dragged. */
  holds(midi: number): boolean;
  drag(from: number, to: number): boolean;
  dropped(): void;
}

/**
 * The keyboard. A press plays that very note, louder nearer the front of the
 * key. A slide sweeps over the notes that fit the chord. A slide that starts
 * on a voice of the chord takes that voice along.
 */
export class Piano {
  private root: HTMLElement;
  private hands: PianoHands;
  private keys = new Map<number, HTMLElement>();
  private fingers = new Map<number, { midi: number | null; start: number; dragging: boolean; slid: boolean }>();
  low = 48;
  high = 96;

  constructor(root: HTMLElement, hands: PianoHands) {
    this.root = root;
    this.hands = hands;
    this.build();
    root.addEventListener('pointerdown', this.press);
    root.addEventListener('pointermove', this.slide);
    for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, this.lift);
    root.addEventListener('contextmenu', (event) => event.preventDefault());
    let narrow = this.narrow;
    addEventListener('resize', () => { if (narrow !== this.narrow) { narrow = this.narrow; this.build(); } });
  }

  private get narrow() { return innerWidth < 640; }

  shift(octaves: number) {
    const span = this.narrow ? 24 : 48;
    const low = Math.max(24, Math.min(108 - span, this.low + 12 * octaves));
    if (low !== this.low) { this.low = low; this.build(); }
  }

  get atStart() { return this.low <= 24; }
  get atEnd() { return this.high >= 108; }
  onBuild: () => void = () => {};

  private build() {
    this.high = this.low + (this.narrow ? 24 : 48);
    this.keys.clear();
    const whites: number[] = [];
    for (let midi = this.low; midi <= this.high; midi++) if (!isBlack(midi)) whites.push(midi);
    const width = 100 / whites.length;
    const make = (midi: number, name: string) => {
      const key = document.createElement('div');
      key.className = name;
      key.dataset.midi = String(midi);
      this.keys.set(midi, key);
      return key;
    };
    const all = whites.map((midi) => make(midi, 'white-key'));
    whites.forEach((midi, i) => {
      if (!isBlack(midi + 1) || midi + 1 > this.high) return;
      const key = make(midi + 1, 'black-key');
      key.style.left = `${(i + 1) * width}%`;
      key.style.width = `${width * 0.6}%`;
      all.push(key);
    });
    this.root.replaceChildren(...all);
    this.onBuild();
  }

  show(name: 'active' | 'playing' | 'fit' | 'next', notes: Iterable<number>) {
    const wanted = new Set(notes);
    for (const [midi, key] of this.keys) key.classList.toggle(name, wanted.has(midi));
  }

  private at(event: PointerEvent) {
    const key = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-midi]');
    if (!key || !this.root.contains(key)) return null;
    const box = key.getBoundingClientRect();
    return { midi: Number(key.dataset.midi), force: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) };
  }

  private press = (event: PointerEvent) => {
    if (event.button) return;
    const at = this.at(event);
    if (!at) return;
    event.preventDefault();
    // Without this a touch belongs to the key it began on.
    (event.target as Element).releasePointerCapture?.(event.pointerId);
    this.fingers.set(event.pointerId, { midi: at.midi, start: at.midi, dragging: false, slid: false });
    this.hands.down(at.midi, 0.36 + 0.5 * at.force);
  };

  private slide = (event: PointerEvent) => {
    const finger = this.fingers.get(event.pointerId);
    if (!finger) return;
    const at = this.at(event);
    if (!at || at.midi === finger.midi) return;
    if (!finger.slid) {
      finger.slid = true;
      finger.dragging = this.hands.holds(finger.start);
      if (finger.dragging) this.hands.up(finger.start);
    }
    if (finger.dragging) {
      if (this.hands.drag(finger.midi!, at.midi)) finger.midi = at.midi;
      return;
    }
    if (!this.hands.fits(at.midi)) return;
    if (finger.midi !== null) this.hands.up(finger.midi);
    finger.midi = at.midi;
    this.hands.down(at.midi, 0.3 + 0.34 * at.force);
  };

  private lift = (event: PointerEvent) => {
    const finger = this.fingers.get(event.pointerId);
    if (!finger) return;
    this.fingers.delete(event.pointerId);
    if (finger.dragging) this.hands.dropped();
    else if (finger.midi !== null) this.hands.up(finger.midi);
  };
}

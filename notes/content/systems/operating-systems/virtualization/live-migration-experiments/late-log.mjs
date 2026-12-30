// How much QEMU finds each time it reads the log of writes, in a model: it reads
// only once the pages it knows of have shrunk to the limit. 65,536 pages, 12,000
// random writes a second, 8,192 pages sent a second, a limit of 300 ms.
//   node late-log.mjs
// Reading the log doesn't start the tracking of those pages afresh. On KVM that
// is done one chunk at a time, before the first page of the chunk is sent
// (KVM_CLEAR_DIRTY_LOG, 1 GiB by default). A write to a page that waits shows up
// at the next look, unless it came before that moment.
const PAGES = 65536, SEND = 8192, WRITES = 12000, LIMIT = 0.3;

function lastLook(chunks, seconds = 150) {
  let seed = 1;
  const random = () => {
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5; seed >>>= 0;
    return seed / 2 ** 32;
  };
  const size = PAGES / chunks;
  const known = new Uint8Array(PAGES).fill(1), log = new Uint8Array(PAGES), stale = new Uint8Array(chunks);
  let left = PAGES, front = 0, found = 0;
  for (let i = 0; i < seconds * (SEND + WRITES); i++) {
    if (left <= SEND * LIMIT) {
      for (let p = 0; p < PAGES; p++) if (log[p] && !known[p]) { known[p] = 1; left++; }
      stale.fill(1);
      found = left;
    }
    if (random() * (SEND + WRITES) < SEND) {
      while (!known[front]) front = (front + 1) % PAGES;
      const c = Math.floor(front / size);
      if (stale[c]) {
        stale[c] = 0;
        for (let p = c * size; p < (c + 1) * size; p++) if (known[p]) log[p] = 0;
      }
      known[front] = 0;
      left--;
    } else log[Math.floor(random() * PAGES)] = 1;
  }
  return found;
}

const show = (name, n) => console.log(`${name.padEnd(36)}${n} pages, ${(n / SEND).toFixed(1)} s`);
show("all in one chunk (up to 1 GiB)", lastLook(1));
show("8 chunks (8 GiB)", lastLook(8));
show("64 chunks (64 GiB)", lastLook(64));
show("the floor", Math.round(PAGES * (1 - SEND / WRITES)));

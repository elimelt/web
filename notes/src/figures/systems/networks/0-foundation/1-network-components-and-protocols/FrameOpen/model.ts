// Readers of a frame. Each is given the bytes that are left and reads them as
// its own, whether or not they are: the checks are those of Linux 6.18
// (net/ipv4) and, for the programs, of their protocols. A reader that accepts
// its bytes says how many are its header and which number names the next one.

export type Id = "ethernet" | "arp" | "ipv4" | "ipv6" | "icmp" | "tcp" | "udp" | "vxlan" | "dns" | "ntp" | "web" | "mail" | "dnstcp";
export type Table = "ethertype" | "protocol" | "udp" | "tcp";
export type Span = [at: number, length: number];

export const NAME: Record<Id, string> = {
  ethernet: "Ethernet", arp: "ARP", ipv4: "IPv4", ipv6: "IPv6", icmp: "ICMP", tcp: "TCP", udp: "UDP",
  vxlan: "VXLAN", dns: "DNS server", ntp: "Time server", web: "Web server", mail: "Mail server", dnstcp: "DNS server",
};
export const TABLES: Record<Table, [number, Id][]> = {
  ethertype: [[0x0806, "arp"], [0x0800, "ipv4"], [0x86dd, "ipv6"]],
  protocol: [[1, "icmp"], [6, "tcp"], [17, "udp"]],
  udp: [[53, "dns"], [123, "ntp"], [4789, "vxlan"]],
  tcp: [[25, "mail"], [53, "dnstcp"], [80, "web"]],
};

export interface Reading {
  ok: boolean;
  /** What the reader makes of the bytes, as a sentence. */
  says: string;
  /** Bytes the sentence is about, and the ones that gave the mistake away. */
  read: Span[];
  bad?: Span;
  header: number;
  /** Where this reader's bytes end; anything after them is padding. */
  end: number;
  next?: { at: number; length: number; value: number; table: Table };
  /** VXLAN has no such number: an Ethernet frame always follows. */
  always?: Id;
}
export type Around = { from: number[]; to: number[] } | undefined;

const u16 = (b: number[], at: number): number => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const mac = (b: number[], at: number): string => b.slice(at, at + 6).map((x) => x.toString(16).padStart(2, "0")).join(":");
const ip = (b: number[], at: number): string => b.slice(at, at + 4).join(".");
const text = (b: number[]): string => String.fromCharCode(...b);
const n = (x: number): string => x.toLocaleString("en-US");
const hex = (b: number[]): string => b.map((x) => x.toString(16).padStart(2, "0")).join(" ");
const bytesOf = (x: number): string => `${n(x)} ${x === 1 ? "byte" : "bytes"}`;

export function sum(b: number[]): number {
  let s = 0;
  for (let i = 0; i < b.length; i += 2) s += u16(b, i);
  while (s > 0xffff) s = (s & 0xffff) + (s >>> 16);
  return s;
}
const pseudo = (a: Around, proto: number, length: number): number[] => (a ? [...a.from, ...a.to, 0, proto, length >> 8, length & 255] : []);

type Reader = (b: number[], around: Around) => Reading;
const no = (says: string, read: Span[], bad: Span): Reading => ({ ok: false, says, read, bad, header: 0, end: 0 });

const ports = (b: number[]): string => {
  const known = [80, 53, 4789].includes(u16(b, 2));
  return `reads ports ${u16(b, 0)} and ${u16(b, 2)}${known ? ", both right" : ", which nobody sent"}.`;
};

export const READERS: Record<Id, Reader> = {
  ethernet: (b) => ({
    ok: true, read: [[0, 12]], header: 14, end: b.length,
    says: b.slice(0, 6).every((x) => x === 255) ? `For every card on the cable, from ${mac(b, 6)}.` : `For the card ${mac(b, 0)}, from ${mac(b, 6)}.`,
    next: { at: 12, length: 2, value: u16(b, 12), table: "ethertype" },
  }),
  arp: (b) => {
    if (b[4] !== 6 || b[5] !== 4) return no(`ARP expects the length of an Ethernet address here, 6. It finds ${b[4]} (${hex([b[4]])}).`, [[4, 1]], [4, 1]);
    return { ok: true, says: `Who has ${ip(b, 24)}? Tell ${ip(b, 14)}.`, read: [], header: 28, end: 28 };
  },
  ipv4: (b) => {
    if (b[0] >> 4 !== 4) return no(`IPv4 expects its version here, 4. It finds ${b[0] >> 4}.`, [[0, 1]], [0, 1]);
    const header = (b[0] & 15) * 4, end = u16(b, 2);
    if (header < 20 || sum(b.slice(0, header)) !== 0xffff || end > b.length || end < header) return no("IPv4 finds a header that doesn’t add up.", [[0, 20]], [10, 2]);
    return { ok: true, says: `For the machine ${ip(b, 16)}, from ${ip(b, 12)}.`, read: [[12, 8]], header, end, next: { at: 9, length: 1, value: b[9], table: "protocol" } };
  },
  ipv6: (b) => (b[0] >> 4 === 6 ? { ok: true, says: "An IPv6 packet.", read: [], header: 40, end: b.length } : no(`IPv6 expects its version here, 6. It finds ${b[0] >> 4}.`, [[0, 1]], [0, 1])),
  icmp: (b) => {
    if (sum(b) !== 0xffff) return no("ICMP adds up all its bytes, and its checksum comes out wrong.", [[0, b.length]], [2, 2]);
    return { ok: true, says: b[0] === 8 ? "A ping. Send these bytes back." : `A message of type ${b[0]}.`, read: [], header: 8, end: b.length };
  },
  tcp: (b, around) => {
    const header = (b[12] >> 4) * 4;
    if (header < 20) return no(`TCP ${ports(b)} Then it expects the length of its own header, at least 20 bytes. It finds ${header}.`, [[0, 4], [12, 1]], [12, 1]);
    if (header > b.length || sum([...pseudo(around, 6, b.length), ...b]) !== 0xffff) return no(`TCP ${ports(b)} Then its checksum comes out wrong.`, [[0, 4], [16, 2]], [16, 2]);
    return { ok: true, says: `For port ${u16(b, 2)}, from port ${u16(b, 0)}.`, read: [[0, 4]], header, end: b.length, next: { at: 2, length: 2, value: u16(b, 2), table: "tcp" } };
  },
  udp: (b, around) => {
    const end = u16(b, 4);
    if (end < 8 || end > b.length) return no(`UDP ${ports(b)} Then it expects the length of the message. It finds ${bytesOf(end)} (${hex(b.slice(4, 6))}), and there are ${b.length}.`, [[0, 6]], [4, 2]);
    if (u16(b, 6) && sum([...pseudo(around, 17, end), ...b.slice(0, end)]) !== 0xffff) return no(`UDP ${ports(b)} Then its checksum comes out wrong.`, [[0, 4], [6, 2]], [6, 2]);
    return { ok: true, says: `For port ${u16(b, 2)}, from port ${u16(b, 0)}.`, read: [[0, 4]], header: 8, end, next: { at: 2, length: 2, value: u16(b, 2), table: "udp" } };
  },
  vxlan: (b) => {
    const network = (b[4] << 16) | u16(b, 5);
    // Without this bit there is no network number at all. The recording server had one virtual network, 7.
    if (!(b[0] & 8) || network !== 7) return no(`VXLAN reads the number of a virtual network, ${network}. This machine has only network 7.`, [[4, 3]], [4, 3]);
    return { ok: true, says: `For virtual network ${network}. Another Ethernet frame follows.`, read: [[4, 3]], header: 8, end: b.length, always: "ethernet" };
  },
  dns: (b) => {
    const asked = u16(b, 4), answers = u16(b, 6);
    if (asked !== 1 || answers) return no(`The DNS server expects one question. It finds ${asked || "none"}, and ${n(answers)} answers.`, [[4, 4]], [4, 4]);
    const labels: string[] = [];
    let at = 12;
    while (b[at] && b[at] < 64) labels.push(text(b.slice(at + 1, (at += b[at] + 1))));
    return { ok: true, says: `What is the address of ${labels.join(".")}?`, read: [], header: b.length, end: b.length };
  },
  ntp: (b) => {
    if (b.length < 48) return no(`The time server expects at least 48 bytes. It finds ${b.length}.`, [[0, b.length]], [0, b.length]);
    const mode = b[0] & 7;
    if (mode === 0) return no("The time server expects the kind of request in the first byte. It finds 0, which is reserved.", [[0, 1]], [0, 1]);
    return { ok: true, says: "What time is it?", read: [], header: 48, end: b.length };
  },
  web: (b) => {
    const line = text(b).split("\r\n")[0];
    if (!/^[A-Z]+ \S+ HTTP\/1\.[01]$/.test(line)) return no("The web server expects a request line.", [[0, 4]], [0, 4]);
    return { ok: true, says: line, read: [], header: b.length, end: b.length };
  },
  mail: (b) => {
    const word = text(b).split(/[ \r]/)[0];
    if (!/^(HELO|EHLO|MAIL|RCPT|DATA|QUIT|NOOP|RSET|VRFY)$/i.test(word)) return no(`The mail server expects a command such as HELO. It finds “${word}”, and answers that it doesn’t know that one.`, [[0, word.length]], [0, word.length]);
    return { ok: true, says: word, read: [], header: b.length, end: b.length };
  },
  dnstcp: (b) => {
    const length = u16(b, 0);
    if (length > b.length - 2) return no(`Over TCP, a DNS server expects the length of the question first. It takes “${text(b.slice(0, 2))}” for ${n(length)}, and waits for the other ${n(length - (b.length - 2))} bytes.`, [[0, 2]], [0, 2]);
    return READERS.dns(b.slice(2), undefined);
  },
};

/** A header that has been read, or the message at the end. */
export interface Layer { id: Id; start: number; header: number; end: number; reading: Reading }

/** The right readers of a frame, first to last. */
export function open(frame: number[]): Layer[] {
  const out: Layer[] = [];
  let id: Id | undefined = "ethernet", start = 0, end = frame.length, around: Around;
  while (id) {
    const b = frame.slice(start, end);
    const reading: Reading = READERS[id](b, around);
    if (!reading.ok) throw new Error(`${id} refuses its own bytes: ${reading.says}`);
    if (id === "ipv4") around = { from: b.slice(12, 16), to: b.slice(16, 20) };
    end = start + reading.end;
    out.push({ id, start, header: reading.header, end, reading });
    start += reading.header;
    const { next, always } = reading;
    id = next ? TABLES[next.table].find(([v]) => v === next.value)?.[1] : always;
  }
  return out;
}

/** What a reader makes of the bytes after layer k of a frame. */
export function hand(layers: Layer[], frame: number[], k: number, id: Id): Reading {
  const after = layers[k];
  const box = layers.slice(0, k + 1).findLast((l) => l.id === "ipv4");
  const around = box && { from: frame.slice(box.start + 12, box.start + 16), to: frame.slice(box.start + 16, box.start + 20) };
  return READERS[id](frame.slice(after.start + after.header, after.end), around);
}

/** `wrong` is the reader last tried in vain; `right` is set when the last choice was the right one. */
export interface State { frame: number; open: number; wrong?: Id; right?: boolean }

/** How many layers are open once layer `open` is: one that is always followed by the same reader brings it along. */
export function settle(layers: Layer[], open: number): number {
  while (open < layers.length && layers[open - 1].reading.always) open++;
  return open;
}

/** Headers that are open when a frame is picked: a question that an earlier frame has asked is not asked again. */
export const FIRST = [1, 2, 2, 3, 1];

/** "4 2 tcp": frame 4, two layers open, and TCP was tried on the rest. "4 all" opens everything. */
export function parse(text: string, frames: number[][]): State {
  const [f, k = "1", wrong] = text.split(" ");
  const frame = Number(f) - 1, layers = open(frames[frame]);
  return { frame, open: settle(layers, k === "all" ? layers.length : Number(k)), wrong: wrong as Id | undefined };
}

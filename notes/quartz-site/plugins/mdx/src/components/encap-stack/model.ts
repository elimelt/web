// Header construction for the encapsulation figure. Each layer builds its real
// header around the bytes of the layer above: a DNS query or an HTTP request,
// a UDP or TCP header with its pseudo-header checksum, an IPv4 header with its
// header checksum, and an Ethernet II header, padding and frame check
// sequence. The stack is listed top first, and each layer's demultiplexing
// field (EtherType, IPv4 protocol, destination port) has to name the layer
// directly above it, or the order is rejected with the reason.

export type LayerId = "ethernet" | "ipv4" | "udp" | "tcp" | "dns" | "http";

export interface LayerInfo {
  id: LayerId;
  name: string;
  kind: "link" | "network" | "transport" | "application";
}

export const LAYERS: Record<LayerId, LayerInfo> = {
  http: { id: "http", name: "HTTP", kind: "application" },
  dns: { id: "dns", name: "DNS", kind: "application" },
  tcp: { id: "tcp", name: "TCP", kind: "transport" },
  udp: { id: "udp", name: "UDP", kind: "transport" },
  ipv4: { id: "ipv4", name: "IPv4", kind: "network" },
  ethernet: { id: "ethernet", name: "Ethernet", kind: "link" },
};

export const PALETTE: LayerId[] = ["ethernet", "ipv4", "udp", "tcp", "dns", "http"];

// Fixed example values. Addresses come from the documentation ranges
// (RFC 5737) and locally administered MAC addresses.
export const SRC_IP = [192, 0, 2, 10];
export const DST_IP = [198, 51, 100, 53];
export const SRC_MAC = [0x02, 0x00, 0x00, 0x00, 0x00, 0x0a];
export const DST_MAC = [0x02, 0x00, 0x00, 0x00, 0x00, 0xfe];
export const SRC_PORT = 52113;
export const IP_ID = 0x4d2e;
export const TTL = 64;
export const TCP_SEQ = 0x3a9f61c2;
export const TCP_ACK = 0x8b14d7e0;
export const TCP_WINDOW = 64240;
export const DNS_ID = 0x1a2b;

export const ETHERTYPE: Partial<Record<LayerId, number>> = { ipv4: 0x0800 };
export const IP_PROTO: Partial<Record<LayerId, number>> = { tcp: 6, udp: 17 };
export const PORT: Partial<Record<LayerId, number>> = { dns: 53, http: 80 };

/** Why `upper` cannot sit directly on `lower`, or null if a field can name it. */
export function pairProblem(upper: LayerId, lower: LayerId): string | null {
  const U = LAYERS[upper].name;
  if (upper === "ethernet") return "Ethernet is the link layer: its frame goes onto the wire, so it has to be the bottom block.";
  switch (lower) {
    case "ethernet":
      return upper in ETHERTYPE
        ? null
        : `No EtherType names ${U}. Ethernet carries ${U} only inside an IP packet, since ${U} has no addresses of its own for routing.`;
    case "ipv4":
      if (upper in IP_PROTO) return null;
      if (upper === "ipv4") return "Each block is used once here, so IP-in-IP (protocol 4) is not built.";
      return `IPv4's protocol field names a transport protocol (6 for TCP, 17 for UDP). ${U} has no protocol number, so a transport layer has to sit between them.`;
    case "udp":
      if (upper === "dns") return null;
      if (upper === "http")
        return "HTTP/1.1 relies on TCP's reliable, ordered byte stream. HTTP over UDP is HTTP/3, which needs QUIC between them.";
      return `UDP's destination port names an application process, not another ${LAYERS[upper].kind} protocol. Carrying ${U} inside UDP is tunnelling, which takes a tunnel header not modelled here.`;
    case "tcp":
      if (upper === "dns" || upper === "http") return null;
      return `TCP's destination port names an application process, not another ${LAYERS[upper].kind} protocol.`;
    case "dns":
      return "A DNS message has no field that names a protocol inside it; it is the top of its stack.";
    case "http":
      if (upper === "dns")
        return "DNS over HTTPS (RFC 8484) carries DNS messages in HTTP bodies, but over TLS, which is not one of these blocks.";
      return `An HTTP body is application data; no HTTP header names ${U} as a protocol layer inside it.`;
  }
}

export interface Check {
  ok: boolean;
  reason: string;
}

/**
 * Checks a stack listed top first: adjacent pairs, then the bottom block.
 * `first` names a pair (by its upper index) to report before the others,
 * so an edit is explained by the pair it created.
 */
export function check(stack: LayerId[], first = -1): Check {
  if (new Set(stack).size !== stack.length) return { ok: false, reason: "Each block can be used once." };
  if (first >= 0 && first + 1 < stack.length) {
    const why = pairProblem(stack[first], stack[first + 1]);
    if (why) return { ok: false, reason: why };
  }
  for (let i = 0; i + 1 < stack.length; i++) {
    const why = pairProblem(stack[i], stack[i + 1]);
    if (why) return { ok: false, reason: why };
  }
  if (stack.length && stack[stack.length - 1] !== "ethernet")
    return { ok: false, reason: "The bottom block has to put the frame on the wire, and only Ethernet does that here." };
  return { ok: true, reason: "" };
}

// ---- Byte helpers.

const u16 = (v: number) => [(v >>> 8) & 0xff, v & 0xff];
const u32 = (v: number) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];

/** RFC 1071 Internet checksum of a byte array (odd length padded with a zero byte). */
export function inetChecksum(bytes: number[]): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 2) sum += (bytes[i] << 8) | (bytes[i + 1] ?? 0);
  while (sum > 0xffff) sum = (sum & 0xffff) + (sum >>> 16);
  return ~sum & 0xffff;
}

let crcTable: number[] | null = null;
/** CRC-32 (IEEE 802.3), as Ethernet's frame check sequence uses it. */
export function crc32(bytes: number[]): number {
  if (!crcTable) {
    crcTable = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable.push(c >>> 0);
    }
  }
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- Application messages.

/** Whether a name can go in a DNS question: labels of 1 to 63 letters, digits and hyphens. */
export function validName(name: string): boolean {
  if (!name || name.length > 253) return false;
  return name.split(".").every((l) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(l));
}

/** A path for the request line: starts with a slash, visible ASCII, no spaces. */
export function validPath(path: string): boolean {
  return /^\/[\x21-\x7e]{0,199}$/.test(path);
}

/** A standard DNS query: header with recursion desired, one question, type A, class IN. */
export function dnsQuery(name: string, id = DNS_ID): number[] {
  const out = [...u16(id), ...u16(0x0100), ...u16(1), ...u16(0), ...u16(0), ...u16(0)];
  for (const label of name.split(".")) {
    out.push(label.length);
    for (const ch of label) out.push(ch.charCodeAt(0));
  }
  out.push(0, ...u16(1), ...u16(1));
  return out;
}

export function httpRequest(path: string, host = "example.com"): number[] {
  const text = `GET ${path} HTTP/1.1\r\nHost: ${host}\r\n\r\n`;
  return Array.from(text, (ch) => ch.charCodeAt(0));
}

// ---- Headers.

function pseudo(proto: number, length: number): number[] {
  return [...SRC_IP, ...DST_IP, 0, proto, ...u16(length)];
}

export function udpDatagram(dstPort: number, payload: number[], srcPort = SRC_PORT): number[] {
  const len = 8 + payload.length;
  const seg = [...u16(srcPort), ...u16(dstPort), ...u16(len), 0, 0, ...payload];
  let c = inetChecksum([...pseudo(17, len), ...seg]);
  if (c === 0) c = 0xffff; // RFC 768: a computed zero is sent as all ones
  seg[6] = c >>> 8;
  seg[7] = c & 0xff;
  return seg;
}

export function tcpSegment(dstPort: number, payload: number[], srcPort = SRC_PORT): number[] {
  const flags = payload.length ? 0x18 : 0x10; // PSH|ACK with data, ACK without
  const seg = [...u16(srcPort), ...u16(dstPort), ...u32(TCP_SEQ), ...u32(TCP_ACK), 5 << 4, flags, ...u16(TCP_WINDOW), 0, 0, 0, 0, ...payload];
  const c = inetChecksum([...pseudo(6, seg.length), ...seg]);
  seg[16] = c >>> 8;
  seg[17] = c & 0xff;
  return seg;
}

export function ipv4Packet(proto: number, payload: number[]): number[] {
  const total = 20 + payload.length;
  const h = [0x45, 0, ...u16(total), ...u16(IP_ID), 0x40, 0, TTL, proto, 0, 0, ...SRC_IP, ...DST_IP];
  const c = inetChecksum(h);
  h[10] = c >>> 8;
  h[11] = c & 0xff;
  return [...h, ...payload];
}

/** Ethernet II frame: header, payload, zero padding to 60 bytes, then the FCS (sent least significant byte first). */
export function ethernetFrame(etherType: number, payload: number[]): number[] {
  const f = [...DST_MAC, ...SRC_MAC, ...u16(etherType), ...payload];
  while (f.length < 60) f.push(0);
  const fcs = crc32(f);
  return [...f, fcs & 0xff, (fcs >>> 8) & 0xff, (fcs >>> 16) & 0xff, fcs >>> 24];
}

// ---- The whole frame, with every byte attributed to a layer and field.

export type Owner = LayerId | "pad";

export interface Field {
  owner: Owner;
  name: string;
  start: number;
  length: number;
  /** A readable value, for labels. */
  value: string;
  /** Set on the field that names the layer above. */
  names?: LayerId | "unset";
}

export interface Frame {
  bytes: number[];
  fields: Field[];
  /** Header (and trailer) bytes added by each layer, top first. */
  overhead: Array<{ layer: LayerId; bytes: number }>;
  appBytes: number;
  pad: number;
}

export interface Messages {
  name: string;
  path: string;
}

export const DEFAULT_MESSAGES: Messages = { name: "example.com", path: "/" };

const hex = (v: number, digits: number) => `0x${v.toString(16).padStart(digits, "0")}`;

/**
 * Builds the bytes of a valid stack (top first). A stack whose top is not an
 * application carries no payload, and the top layer's demultiplexing field is
 * marked unset (sent as zero).
 */
export function build(stack: LayerId[], msg: Messages = DEFAULT_MESSAGES): Frame {
  if (!check(stack).ok) throw new Error(`invalid stack ${stack.join("/")}`);
  // Work bottom-up over the list from the top: each layer wraps what is above.
  let bytes: number[] = [];
  let fields: Field[] = [];
  const overhead: Frame["overhead"] = [];
  let appBytes = 0;
  let pad = 0;
  const shift = (fs: Field[], by: number) => fs.map((f) => ({ ...f, start: f.start + by }));

  for (let i = 0; i < stack.length; i++) {
    const layer = stack[i];
    const above: LayerId | undefined = stack[i - 1];
    const before = bytes.length;
    if (layer === "dns") {
      const q = dnsQuery(msg.name);
      bytes = q;
      fields = [
        { owner: "dns", name: "ID", start: 0, length: 2, value: hex(DNS_ID, 4) },
        { owner: "dns", name: "Flags", start: 2, length: 2, value: "0x0100 (recursion desired)" },
        { owner: "dns", name: "Counts", start: 4, length: 8, value: "1 question" },
        { owner: "dns", name: "Question", start: 12, length: q.length - 12, value: `${msg.name} A IN` },
      ];
      appBytes = q.length;
    } else if (layer === "http") {
      bytes = httpRequest(msg.path);
      fields = [{ owner: "http", name: "Request", start: 0, length: bytes.length, value: `GET ${msg.path}` }];
      appBytes = bytes.length;
    } else if (layer === "udp" || layer === "tcp") {
      let payload = bytes;
      let inner = fields;
      if (layer === "tcp" && above === "dns") {
        // RFC 1035 4.2.2: over TCP a DNS message is preceded by its length.
        payload = [...u16(bytes.length), ...bytes];
        inner = [{ owner: "dns", name: "Length prefix", start: 0, length: 2, value: String(bytes.length) }, ...shift(fields, 2)];
        appBytes += 2;
      }
      const port = above ? PORT[above]! : 0;
      const seg = layer === "udp" ? udpDatagram(port, payload) : tcpSegment(port, payload);
      const hl = layer === "udp" ? 8 : 20;
      const ck = layer === "udp" ? 6 : 16;
      const ckv = (seg[ck] << 8) | seg[ck + 1];
      const own: Field[] = [
        { owner: layer, name: "Source port", start: 0, length: 2, value: String(SRC_PORT) },
        { owner: layer, name: "Destination port", start: 2, length: 2, value: above ? String(port) : "unset", names: above ?? "unset" },
      ];
      if (layer === "udp") {
        own.push({ owner: "udp", name: "Length", start: 4, length: 2, value: String(seg.length) });
      } else {
        own.push(
          { owner: "tcp", name: "Sequence number", start: 4, length: 4, value: String(TCP_SEQ) },
          { owner: "tcp", name: "Acknowledgment number", start: 8, length: 4, value: String(TCP_ACK) },
          { owner: "tcp", name: "Header length, flags", start: 12, length: 2, value: payload.length ? "20 bytes, PSH ACK" : "20 bytes, ACK" },
          { owner: "tcp", name: "Window", start: 14, length: 2, value: String(TCP_WINDOW) },
        );
      }
      own.push({ owner: layer, name: "Checksum", start: ck, length: 2, value: hex(ckv, 4) });
      if (layer === "tcp") own.push({ owner: "tcp", name: "Urgent pointer", start: 18, length: 2, value: "0" });
      bytes = seg;
      fields = [...own, ...shift(inner, hl)];
    } else if (layer === "ipv4") {
      const proto = above ? IP_PROTO[above]! : 0;
      const pkt = ipv4Packet(proto, bytes);
      const ckv = (pkt[10] << 8) | pkt[11];
      fields = [
        { owner: "ipv4", name: "Version, header length", start: 0, length: 1, value: "4, 20 bytes" },
        { owner: "ipv4", name: "Type of service", start: 1, length: 1, value: "0" },
        { owner: "ipv4", name: "Total length", start: 2, length: 2, value: String(pkt.length) },
        { owner: "ipv4", name: "Identification", start: 4, length: 2, value: hex(IP_ID, 4) },
        { owner: "ipv4", name: "Flags, fragment offset", start: 6, length: 2, value: "don't fragment" },
        { owner: "ipv4", name: "Time to live", start: 8, length: 1, value: String(TTL) },
        { owner: "ipv4", name: "Protocol", start: 9, length: 1, value: above ? String(proto) : "unset", names: above ?? "unset" },
        { owner: "ipv4", name: "Header checksum", start: 10, length: 2, value: hex(ckv, 4) },
        { owner: "ipv4", name: "Source address", start: 12, length: 4, value: SRC_IP.join(".") },
        { owner: "ipv4", name: "Destination address", start: 16, length: 4, value: DST_IP.join(".") },
        ...shift(fields, 20),
      ];
      bytes = pkt;
    } else {
      const et = above ? ETHERTYPE[above]! : 0;
      const inner = bytes.length;
      const f = ethernetFrame(et, bytes);
      pad = f.length - 4 - 14 - inner;
      const mac = (m: number[]) => m.map((b) => b.toString(16).padStart(2, "0")).join(":");
      fields = [
        { owner: "ethernet", name: "Destination MAC", start: 0, length: 6, value: mac(DST_MAC) },
        { owner: "ethernet", name: "Source MAC", start: 6, length: 6, value: mac(SRC_MAC) },
        { owner: "ethernet", name: "EtherType", start: 12, length: 2, value: above ? hex(et, 4) : "unset", names: above ?? "unset" },
        ...shift(fields, 14),
      ];
      if (pad) fields.push({ owner: "pad", name: "Padding to 60 bytes", start: 14 + inner, length: pad, value: `${pad} zero bytes` });
      const fcs = f.slice(-4);
      fields.push({ owner: "ethernet", name: "Frame check sequence", start: f.length - 4, length: 4, value: hex((fcs[0] | (fcs[1] << 8) | (fcs[2] << 16) | (fcs[3] << 24)) >>> 0, 8) });
      bytes = f;
    }
    if (LAYERS[layer].kind !== "application") {
      const added = bytes.length - before - (layer === "ethernet" ? pad : 0) - (layer === "tcp" && above === "dns" ? 2 : 0);
      overhead.push({ layer, bytes: added });
    }
  }
  return { bytes, fields, overhead, appBytes, pad };
}

/** The layer each byte belongs to. */
export function owners(frame: Frame): Owner[] {
  const out: Owner[] = new Array(frame.bytes.length);
  for (const f of frame.fields) for (let i = f.start; i < f.start + f.length; i++) out[i] = f.owner;
  return out;
}

// ---- Edits, each checked before it is applied.

export interface Edit {
  ok: boolean;
  stack: LayerId[];
  reason: string;
}

function attempt(next: LayerId[], prefix: string, first = -1): Edit {
  const c = check(next, first);
  return c.ok ? { ok: true, stack: next, reason: "" } : { ok: false, stack: next, reason: `${prefix} ${c.reason}` };
}

/** Puts a block from the palette on top of the stack. */
export function push(stack: LayerId[], layer: LayerId): Edit {
  if (stack.includes(layer)) return { ok: false, stack, reason: `${LAYERS[layer].name} is already in the stack.` };
  return attempt([layer, ...stack], `${LAYERS[layer].name} can't go on top of ${stack.length ? LAYERS[stack[0]].name : "nothing"}.`);
}

/** Moves the block at index i by delta (−1 is up, toward the top). */
export function move(stack: LayerId[], i: number, delta: number): Edit {
  const j = i + delta;
  if (j < 0 || j >= stack.length) return { ok: false, stack, reason: "" };
  const next = [...stack];
  [next[i], next[j]] = [next[j], next[i]];
  return attempt(next, `${LAYERS[stack[i]].name} can't move ${delta < 0 ? "above" : "below"} ${LAYERS[stack[j]].name}.`, Math.min(i, j));
}

export function remove(stack: LayerId[], i: number): Edit {
  const next = stack.filter((_, k) => k !== i);
  return attempt(next, `Removing ${LAYERS[stack[i]].name} would put ${i > 0 ? LAYERS[stack[i - 1]].name : "nothing"} on ${i + 1 < stack.length ? LAYERS[stack[i + 1]].name : "nothing"}.`, i - 1);
}

/** Parses a stack attribute such as "dns,udp,ipv4,ethernet", falling back to the default if invalid. */
export const DEFAULT_STACK: LayerId[] = ["dns", "udp", "ipv4", "ethernet"];
export function parseStack(text: unknown): LayerId[] {
  if (typeof text !== "string") return [...DEFAULT_STACK];
  const ids = text.split(",").map((s) => s.trim().toLowerCase()) as LayerId[];
  if (!ids.every((id) => id in LAYERS) || !check(ids).ok) return [...DEFAULT_STACK];
  return ids;
}

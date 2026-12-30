// One sign-in, message by message. The page in between knows nothing about proofs: it hands on whatever
// it gets, in both directions. Who ends up signed in follows from what the person and the site send.
export const PROOFS = {
  password: "Password",
  code: "+ six-digit code",
  push: "+ yes-or-no prompt",
  number: "+ number prompt",
  passkey: "Passkey",
};
export const PLACES = { direct: "on the real site", between: "on a page in between", away: "not signing in" };
export const BROWSERS = {
  strict: "finds no passkey for that name",
  signs: "signs anyway, by a fault",
  edited: "signs anyway, and the page changes the name",
};
export type Proof = keyof typeof PROOFS;
export type Place = keyof typeof PLACES;
export type Browser = keyof typeof BROWSERS;
export interface State { proof: Proof; place: Place; browser: Browser }

export const REAL = "staff.example";
export const OTHER = "other.example";
/** RFC 6238's own example: seed 12345678901234567890, 59 seconds after the start of 1970. */
export const CODE = "287082";
export const CHALLENGE = "7Q4x";
const NUMBER = "47";

// The toy signature of proofs.py. It shows which words were signed and is good for nothing else.
const Q = 1152921504606849959n;
const P = 2n * Q + 1n;
const pow = (base: bigint, exp: bigint): bigint => {
  let out = 1n;
  for (let b = base % P, e = exp; e > 0n; e >>= 1n, b = (b * b) % P) if (e & 1n) out = (out * b) % P;
  return out;
};
const mix = (text: string): bigint => {
  let h = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) h = BigInt.asUintN(64, (h ^ BigInt(byte)) * 0x100000001b3n);
  return h % Q;
};
export type Signature = readonly [bigint, bigint];
export function sign(key: bigint, text: string): Signature {
  const nonce = mix(`${key}/${text}`) || 1n;
  const e = mix(`${pow(4n, nonce)}/${text}`);
  return [e, (nonce + key * e) % Q];
}
export const publicKey = (key: bigint): bigint => pow(4n, key);
export function verify(pub: bigint, text: string, [e, s]: Signature): boolean {
  return e === mix(`${(pow(4n, s) * pow(pub, Q - e)) % P}/${text}`);
}
const KEY = 271828182845904523n;

/** 0 is the person with their browser and phone, 1 whoever is in between, 2 the real site. */
export type Lane = 0 | 1 | 2;
/** ask: a question. proof: something that counts as an answer. session: what the winner gets. stop: nothing goes further. */
export type Kind = "ask" | "proof" | "session" | "stop";
export interface Message { from: Lane; to: Lane; kind: Kind; text: string; name?: string }
export type Winner = "person" | "intruder" | "nobody";
export interface Run { messages: Message[]; proof: string[]; winner: Winner; refused?: "name" | "signature" }

const STEPS: Record<Proof, ("password" | "code" | "push" | "number" | "passkey")[]> = {
  password: ["password"], code: ["password", "code"], push: ["password", "push"], number: ["password", "number"], passkey: ["passkey"],
};

export function run({ proof, place, browser }: State): Run {
  const messages: Message[] = [];
  const got: string[] = [];
  const say = (from: Lane, to: Lane, kind: Kind, text: string, name?: string) => messages.push({ from, to, kind, text, ...(name ? { name } : {}) });
  // Whoever has the connection to the real site.
  const client: Lane = place === "direct" ? 0 : 1;
  const toSite = (text: string, name?: string, sent = name) => {
    if (place === "between") say(0, 1, "proof", text, name);
    say(client, 2, "proof", text, sent);
    got.push(sent ? `${text} ${sent}` : text);
  };
  const fromSite = (text: string) => {
    say(2, client, "ask", text);
    if (place === "between") say(1, 0, "ask", text);
  };
  const end = (winner: Winner, refused?: Run["refused"]): Run => ({ messages, proof: got, winner, ...(refused ? { refused } : {}) });

  for (const step of STEPS[proof]) {
    if (step === "password") toSite("password");
    if (step === "code") {
      fromSite("which code?");
      if (place === "away") return say(1, 1, "stop", "has no code"), end("nobody");
      toSite(CODE);
    }
    if (step === "push") {
      say(2, 0, "ask", "phone: is this you?");
      say(0, 2, "proof", place === "away" ? "one tap: yes" : "yes");
      got.push("yes, from the phone");
    }
    if (step === "number") {
      fromSite(`the number is ${NUMBER}`);
      say(2, 0, "ask", "phone: which number?");
      if (place === "away") return say(0, 0, "stop", "was shown no number"), end("nobody");
      say(0, 2, "proof", NUMBER);
      got.push(`${NUMBER}, from the phone`);
    }
    if (step === "passkey") {
      fromSite(`sign ${CHALLENGE}`);
      if (place === "away") return say(1, 1, "stop", "has no passkey"), end("nobody");
      const seen = place === "direct" ? REAL : OTHER;
      if (seen !== REAL && browser === "strict") return say(0, 0, "stop", "no passkey for", OTHER), end("nobody");
      const signature = sign(KEY, `${CHALLENGE} for ${seen}`);
      const named = seen !== REAL && browser === "edited" ? REAL : seen;
      toSite(`signed: ${CHALLENGE} for`, seen, named);
      if (!verify(publicKey(KEY), `${CHALLENGE} for ${named}`, signature)) return say(2, 2, "stop", "signature doesn’t fit"), end("nobody", "signature");
      if (named !== REAL) return say(2, 2, "stop", "wrong name"), end("nobody", "name");
    }
  }
  say(2, client, "session", "session cookie");
  return end(place === "direct" ? "person" : "intruder");
}

/** What the site can tell, in a sentence or two. */
export function verdict(s: State): string {
  const r = run(s);
  if (s.place === "direct") return "The person is signed in. This is what the site expects to see.";
  if (s.place === "away") {
    if (s.proof === "password") return "The intruder is signed in. A stolen password is all that the site asks for.";
    if (s.proof === "push") return "The intruder is signed in as soon as the person taps yes once. The prompt can’t say who is asking.";
    if (s.proof === "code") return "Nobody is signed in. The stolen password isn’t enough, and the code stays safe for as long as the person tells it to nobody.";
    if (s.proof === "number") return "Nobody is signed in. A stray tap isn’t enough any more, and the person has no number to type unless somebody tells them one.";
    return "Nobody is signed in. There is no password to steal, and the passkey is on the person’s devices.";
  }
  if (r.winner === "intruder" && (s.proof === "push" || s.proof === "number")) return "The intruder is signed in. The approval comes from the person’s own phone, as it always does. Only the sign-in that it approves comes from a new address.";
  if (r.winner === "intruder") return "The intruder is signed in. The site was sent the same as when the person signs in directly. Only the address that it came from is new.";
  if (r.refused === "name") return "Nobody is signed in. The signature is good, but it is for another name, and the site refuses it.";
  if (r.refused === "signature") return "Nobody is signed in. The name is right now, but the signature was made over the other one.";
  return "Nobody is signed in. The browser looks for a passkey under the name it is showing and finds none, so there is nothing to hand on.";
}

/** What the answer in the table hangs on, when nobody is signing in: a word for the cell, and the whole of it. */
export const CONDITIONS: Partial<Record<Proof, [string, string]>> = {
  code: ["unless told", "unless the person tells them the code"],
  push: ["if tapped", "if the person taps yes"],
  number: ["unless told", "unless the person is told the number"],
};

export const key = (s: State): string => `${s.proof}/${s.place}/${s.browser}`;
/** "code/between", or "passkey/between/signs". */
export function parse(text: string): State | null {
  const [proof, place, browser = "strict"] = text.split("/");
  return Object.hasOwn(PROOFS, proof) && Object.hasOwn(PLACES, place ?? "") && Object.hasOwn(BROWSERS, browser)
    ? { proof: proof as Proof, place: place as Place, browser: browser as Browser }
    : null;
}

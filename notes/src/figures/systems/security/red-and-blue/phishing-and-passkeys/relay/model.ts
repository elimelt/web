// One sign-in, message by message. The phishing page forwards whatever it receives,
// in both directions. Who ends up signed in follows from what the person and the site send.
export const PROOFS = {
  password: "Password",
  code: "+ one-time code",
  push: "+ push approval",
  number: "+ number matching",
  passkey: "Passkey",
};
export const PLACES = { direct: "on the real site", between: "on a phishing page that relays", away: "not signing in" };
export const BROWSERS = {
  strict: "finds no passkey for that name (normal)",
  signs: "signs anyway, because of a fault",
  edited: "signs anyway, and the page replaces the name",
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

/** 0 is the person with their browser and phone, 1 the attacker or their page, 2 the real site. */
export type Lane = 0 | 1 | 2;
/** ask: a question. proof: something that counts as an answer. session: what the client gets. stop: nothing goes further. */
export type Kind = "ask" | "proof" | "session" | "stop";
export interface Message { from: Lane; to: Lane; kind: Kind; text: string; name?: string }
export type Winner = "person" | "attacker" | "nobody";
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
      fromSite("enter the code");
      if (place === "away") return say(1, 1, "stop", "has no code"), end("nobody");
      toSite(CODE);
    }
    if (step === "push") {
      say(2, 0, "ask", "phone: approve sign-in?");
      say(0, 2, "proof", "approve");
      got.push("approve, from the phone");
    }
    if (step === "number") {
      fromSite(`the number is ${NUMBER}`);
      say(2, 0, "ask", "phone: enter the number");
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
      if (!verify(publicKey(KEY), `${CHALLENGE} for ${named}`, signature)) return say(2, 2, "stop", "signature doesn’t match"), end("nobody", "signature");
      if (named !== REAL) return say(2, 2, "stop", "wrong name"), end("nobody", "name");
    }
  }
  say(2, client, "session", "session cookie");
  return end(place === "direct" ? "person" : "attacker");
}

/** The result and its cause, in a sentence or two. */
export function verdict(s: State): string {
  const r = run(s);
  if (s.place === "direct") return "The person is signed in on the real site.";
  if (s.place === "away") {
    if (s.proof === "password") return "The attacker is signed in. The site requires only the password.";
    if (s.proof === "push") return "The attacker is signed in if the person approves one prompt. The prompt doesn’t show who started the sign-in.";
    if (s.proof === "code") return "Nobody is signed in. The attacker has the password but no code, unless the person discloses one.";
    if (s.proof === "number") return "Nobody is signed in. The person has no number to type, unless the attacker tells them one.";
    return "Nobody is signed in. The site doesn’t use the password, and the passkey is on the person’s devices.";
  }
  if (r.winner === "attacker" && (s.proof === "push" || s.proof === "number")) return "The attacker is signed in. The approval comes from the person’s own phone, but the sign-in it approves was started by the phishing page.";
  if (r.winner === "attacker") return "The attacker is signed in. The site received the same proof as in a direct sign-in, from a different network address.";
  if (r.refused === "name") return "Nobody is signed in. The signature is valid, but the signed name is not the site’s, so the site rejects it.";
  if (r.refused === "signature") return "Nobody is signed in. The name was replaced, so the signature no longer matches the statement.";
  return "Nobody is signed in. The browser finds no passkey for other.example, so there is no signature to relay.";
}

/** The condition on a result when the person isn’t signing in: short for the cell, long for its label. */
export const CONDITIONS: Partial<Record<Proof, [string, string]>> = {
  code: ["unless given", "unless the person shares the code"],
  push: ["if approved", "if the person approves the prompt"],
  number: ["unless given", "unless the attacker tells the person the number"],
};

export const key = (s: State): string => `${s.proof}/${s.place}/${s.browser}`;
/** "code/between", or "passkey/between/signs". */
export function parse(text: string): State | null {
  const [proof, place, browser = "strict"] = text.split("/");
  return Object.hasOwn(PROOFS, proof) && Object.hasOwn(PLACES, place ?? "") && Object.hasOwn(BROWSERS, browser)
    ? { proof: proof as Proof, place: place as Place, browser: browser as Browser }
    : null;
}

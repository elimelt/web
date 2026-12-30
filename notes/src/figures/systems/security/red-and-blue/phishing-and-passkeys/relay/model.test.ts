// The figure against proofs.json, and against what the text says about it.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import recorded from "../../../../../../../content/systems/security/red-and-blue/phishing-and-passkeys-experiments/proofs.json" with { type: "json" };
import { BROWSERS, CHALLENGE, CODE, CONDITIONS, key, parse, PLACES, PROOFS, publicKey, REAL, run, sign, verdict, verify, type Browser, type Place, type Proof } from "./model.ts";

const all = (Object.keys(PROOFS) as Proof[]).flatMap((proof) => (Object.keys(PLACES) as Place[]).flatMap((place) => (Object.keys(BROWSERS) as Browser[]).map((browser) => ({ proof, place, browser }))));
const at = (text: string) => run(parse(text)!);

test("the code is the RFC's, by node's own HMAC and by proofs.py", () => {
  const mac = createHmac("sha1", "12345678901234567890").update(Buffer.from([0, 0, 0, 0, 0, 0, 0, 1])).digest();
  const n = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
  assert.equal(String(n % 1e6).padStart(6, "0"), CODE);
  assert.equal(recorded.code_at_59, CODE);
});

test("the toy signature agrees with proofs.py", () => {
  const secret = BigInt(recorded.key);
  assert.equal(publicKey(secret), BigInt(recorded.public));
  for (const a of recorded.answers) {
    const s = a.signature.map(BigInt) as unknown as [bigint, bigint];
    assert.equal(verify(publicKey(secret), a.said, s), a.fits, a.case);
  }
  const [real, other] = recorded.answers;
  assert.deepEqual(sign(secret, real.said).map(String), real.signature);
  assert.deepEqual(sign(secret, other.said).map(String), other.signature);
  assert.ok(!verify(publicKey(secret), `${CHALLENGE} for ${REAL}`, sign(secret, other.said)));
});

test("who is signed in", () => {
  const table = Object.keys(PROOFS).map((p) => Object.keys(PLACES).map((w) => at(`${p}/${w}`).winner).join(" "));
  assert.deepEqual(table, [
    "person intruder intruder",
    "person intruder nobody",
    "person intruder intruder",
    "person intruder nobody",
    "person nobody nobody",
  ]);
  assert.deepEqual(["signs", "edited"].map((b) => [at(`passkey/between/${b}`).winner, at(`passkey/between/${b}`).refused]), [["nobody", "name"], ["nobody", "signature"]]);
});

test("the proof is the same as from the person directly, except for the passkey", () => {
  for (const p of Object.keys(PROOFS)) {
    const same = JSON.stringify(at(`${p}/between`).proof) === JSON.stringify(at(`${p}/direct`).proof);
    assert.equal(same, p !== "passkey", p);
  }
});

test("the page in between only hands on, and the session goes to whoever holds the connection", () => {
  for (const s of all) {
    const r = run(s);
    const session = r.messages.filter((m) => m.kind === "session");
    assert.equal(session.length, r.winner === "nobody" ? 0 : 1, key(s));
    if (session.length) assert.equal(session[0].to, r.winner === "person" ? 0 : 1);
    if (s.place === "direct") assert.ok(r.messages.every((m) => m.from !== 1 && m.to !== 1));
    if (s.place === "between") {
      const heard = r.messages.filter((m) => m.from === 0 && m.to === 1).map((m) => m.text);
      assert.deepEqual(r.messages.filter((m) => m.from === 1 && m.to === 2).map((m) => m.text), heard);
    }
    const opening = { person: "The person", intruder: "The intruder", nobody: "Nobody" }[r.winner];
    assert.ok(verdict(s).startsWith(opening), key(s));
  }
});

test("only the passkey keeps a stranger out whatever the person is asked", () => {
  const away = (Object.keys(PROOFS) as Proof[]).filter((p) => at(`${p}/away`).winner === "nobody");
  assert.deepEqual(away.filter((p) => !CONDITIONS[p]), ["passkey"]);
  assert.deepEqual(away.filter((p) => CONDITIONS[p]?.[0].startsWith("unless")), ["code", "number"]);
});

test("states are read from text", () => {
  for (const s of all) assert.deepEqual(parse(key(s)), s);
  for (const bad of ["", "code", "code/nowhere", "toString/direct", "code/between/x"]) assert.equal(parse(bad), null);
});

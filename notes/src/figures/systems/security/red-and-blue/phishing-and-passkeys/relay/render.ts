// A table of who is signed in at the end, whose cells choose the sign-in that is drawn below it.
import { BROWSERS, CONDITIONS, key, OTHER, PLACES, PROOFS, REAL, run, verdict, type Browser, type Lane, type Message, type Place, type Proof, type State } from "./model.ts";

const LANE = { direct: "", between: "Phishing page", away: "Attacker" };
const WHO: Record<Lane, string> = { 0: "person", 1: "attacker", 2: "real site" };

const cell = (proof: Proof, place: Place, now: State): string => {
  const { winner } = run({ proof, place, browser: "strict" });
  const text = winner;
  const [short, long] = (place === "away" && CONDITIONS[proof]) || ["", ""];
  const label = `${PROOFS[proof].replace("+", "Password and")}, the person is ${PLACES[place]}: ${text} is signed in${long && ` ${long}`}`;
  return `<td><button type="button" class="${winner}" data-do="${proof}/${place}" aria-pressed="${proof === now.proof && place === now.place}" aria-label="${label}" disabled><span>${text}</span>${short && `<small>${short}</small>`}</button></td>`;
};

const table = (s: State): string => `<table>
<caption>Who is signed in when the person is …</caption>
<thead><tr><td></td><th scope="col">on the real site</th><th scope="col">on a phishing page that relays</th><th scope="col">not signing in, and the password was stolen</th></tr></thead>
<tbody>${(Object.keys(PROOFS) as Proof[]).map((p) => `<tr><th scope="row"${PROOFS[p].startsWith("+") ? ' class="more"' : ""}>${PROOFS[p]}</th>${(Object.keys(PLACES) as Place[]).map((w) => cell(p, w, s)).join("")}</tr>`).join("")}</tbody>
</table>`;

const named = (n: string): string => `<b class="${n === REAL ? "real" : "other"}">${n}</b>`;

const row = (m: Message): string => {
  const a = Math.min(m.from, m.to), b = Math.max(m.from, m.to);
  const local = a === b;
  const place = local ? `${2 * a + 1} / ${2 * a + 3}` : `${2 * a + 2} / ${2 * b + 2}`;
  const way = local ? "local" : m.to > m.from ? "right" : "left";
  const taken = m.to === 1 && (m.kind === "proof" || m.kind === "session") ? " taken" : "";
  const said = local ? `${WHO[m.from]}: ` : `${WHO[m.from]} to ${WHO[m.to]}: `;
  return `<li><div class="msg ${m.kind} ${way}${taken}" style="grid-column:${place}"><span class="said">${said}</span><span class="text">${m.text}${m.name ? ` ${named(m.name)}` : ""}</span></div></li>`;
};

/** Everything below the table. */
export function lanes(s: State): string {
  const r = run(s);
  return `<div class="heads ${s.place}"><span>Person<small>browser and phone</small></span><span>${LANE[s.place]}${s.place === "between" ? `<small class="other">${OTHER}</small>` : ""}</span><span>Real site<small class="real">${REAL}</small></span></div>
<ol class="${s.place}">${r.messages.map(row).join("")}</ol>`;
}

export const showsBrowser = (s: State): boolean => s.proof === "passkey" && s.place === "between";

export function render(s: State, id: string): string {
  const browsers = (Object.keys(BROWSERS) as Browser[])
    .map((b) => `<label><input type="radio" name="${id}-browser" value="${b}"${b === s.browser ? " checked" : ""} disabled> ${BROWSERS[b]}</label>`).join("");
  return `${table(s)}
<fieldset data-part="browser"${showsBrowser(s) ? "" : " hidden"}><legend>When ${OTHER} requests a signature, the person’s device</legend>${browsers}</fieldset>
<div class="run" data-part="run" data-state="${key(s)}">${lanes(s)}</div>
<p class="verdict" data-part="verdict" aria-live="polite">${verdict(s)}</p>`;
}

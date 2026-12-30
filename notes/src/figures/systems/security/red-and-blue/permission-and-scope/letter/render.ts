import { judge, moved, STEPS, WORD, type EditId, type Say, type State } from "./model.ts";

const MARK: Record<Say, string> = {
  yes: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 6.5 4.5 9.5 10.5 2.5"/></svg>',
  ask: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.2 3.8a2.8 2.6 0 1 1 3.9 2.4Q6 6.7 6 7.9M6 10.3v.9"/></svg>',
  no: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2 10 10M10 2 2 10"/></svg>',
};

/** What the button under a clause offers, and what it says once taken. */
const OFFER: Record<EditId, [string, string]> = {
  signer: ["Have the web agency sign instead", "Have the shop's director sign again"],
  staging: ["Add the staging host", "Take the staging host out"],
  payhost: ["Add the payment host", "Take the payment host out"],
  consent: ["Attach Larch's written consent", "Remove Larch's consent"],
  order: ["Attach an order form that says \u201cday or evening\u201d", "Remove the order form"],
  helpdesk: ["Allow calls to the help desk", "Forbid calls to the help desk"],
  data: ["Strike this clause out", "Put this clause back"],
};

const ins = (on: boolean, text: string) => (on ? ` <ins>${text}</ins>` : "");
const swap = (on: boolean, from: string, to: string) => (on ? `<del>${from}</del> <ins>${to}</ins>` : from);

export interface View {
  state: State;
  /** The state before the last edit, so that the letter can say what it moved. */
  before?: State;
  last?: EditId;
}

function effect(v: View): string {
  const n = moved(v.before!, v.state);
  if (n.length === 0) return "No step moved.";
  if (n.length > 1) return `${n.length} steps moved, now: ${[...new Set(n.map((m) => WORD[m.to]))].join(" or ")}.`;
  return `Step ${STEPS.indexOf(n[0].step) + 1} moved from <b>${WORD[n[0].from]}</b> to <b>${WORD[n[0].to]}</b>.`;
}

export function render(v: View, off = false): string {
  const { state: s } = v;
  const button = (id: EditId) =>
    `<div class="edit"><button type="button" data-edit="${id}"${s.has(id) ? ' class="on"' : ""}${off ? " disabled" : ""}>${OFFER[id][s.has(id) ? 1 : 0]}</button>${
      v.last === id ? `<span role="status">${effect(v)}</span>` : ""
    }</div>`;

  const clauses: [string, string, EditId[]][] = [
    ["Who", "Kettles Ltd owns the systems in clause 2 and asks Plumb Testing Ltd to test them.", []],
    ["Systems", `Only <code>shop.kettles.example</code>${s.has("staging") ? ", <ins><code>staging.kettles.example</code></ins>" : ""}${s.has("payhost") ? ", <ins><code>pay.larch.example</code></ins>" : ""}.`, ["staging", "payhost"]],
    ["Other owners", `Nothing that belongs to anybody else, unless their written consent is attached.${ins(s.has("consent"), "Attached: consent of Larch Payments, 29 December.")}`, ["consent"]],
    ["When", `4 to 15 January 2027, Monday to Friday, 9:00 to 18:00.${ins(s.has("order"), "Attached: order form, \u201cday or evening\u201d.")}`, ["order"]],
    ["How", `Testing the web pages, by hand and with tools, and logging in with test accounts. No overloading. ${swap(s.has("helpdesk"), "No deceiving of staff.", "Calls to the help desk are allowed.")} Anything else: ask first.`, ["helpdesk"]],
    ["Data", s.has("data") ? "<del>If a real customer's data comes into view, stop there, copy nothing and tell us.</del>" : "If a real customer's data comes into view, stop there, copy nothing and tell us.", ["data"]],
    ["Stop and call", "If something breaks, or somebody else has broken in, stop and ring the duty manager, day or night. The director and the duty manager know about this test.", []],
  ];

  const letter = `<div class="sheet"><p class="head"><b>Kettles Ltd</b><span>30 December 2026</span></p>
<p class="subject">Permission to test our web shop</p>
<ol>${clauses.map(([name, text, edits]) => `<li><b>${name}.</b> ${text}${edits.map(button).join("")}</li>`).join("")}</ol>
<p class="signed">Signed: ${swap(s.has("signer"), "the managing director of Kettles Ltd", "the agency that built the web shop")}</p>${button("signer")}</div>`;

  const rows = STEPS.map((step) => {
    const now = judge(step, s);
    const was = v.before && v.last ? judge(step, v.before) : now;
    const changed = was.say !== now.say;
    const by = now.clause === 0 ? now.why : now.clause === 1 ? `signature: ${now.why}` : `clause ${now.clause}: ${now.why}`;
    return `<li class="${now.say}${changed ? " changed" : ""}"><span class="what">${step.what}</span><span class="say">${MARK[now.say]}<b>${WORD[now.say]}</b> <span>${by}</span></span></li>`;
  }).join("");

  const n = (say: Say) => STEPS.filter((x) => judge(x, s).say === say).length;
  return `<div class="cols"><section aria-label="The letter">${letter}</section>
<section aria-label="What the testers plan"><p class="plan"><b>Ten steps the testers have in mind</b><span>${n("yes")} allowed, ${n("ask")} to ask about, ${n("no")} not allowed</span></p><ol class="steps">${rows}</ol></section></div>
<p class="made">The companies, hosts and letter are made up. Steps without a time fall in working hours.</p>`;
}


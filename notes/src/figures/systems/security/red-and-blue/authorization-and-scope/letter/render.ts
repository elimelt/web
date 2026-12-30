import { judge, moved, STEPS, WORD, type EditId, type Say, type State } from "./model.ts";

const MARK: Record<Say, string> = {
  yes: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 6.5 4.5 9.5 10.5 2.5"/></svg>',
  ask: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.2 3.8a2.8 2.6 0 1 1 3.9 2.4Q6 6.7 6 7.9M6 10.3v.9"/></svg>',
  no: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2 10 10M10 2 2 10"/></svg>',
};

/** What the button under a clause offers, and what it says once taken. */
const OFFER: Record<EditId, [string, string]> = {
  signer: ["Change the signer to the web agency", "Change the signer back to the director"],
  staging: ["Add the staging host", "Remove the staging host"],
  payhost: ["Add the payment host", "Remove the payment host"],
  consent: ["Attach Larch's written consent", "Remove Larch's consent"],
  order: ["Attach an order form that says \u201cday or evening\u201d", "Remove the order form"],
  helpdesk: ["Allow calls to the help desk", "Forbid calls to the help desk"],
  data: ["Strike out this clause", "Restore this clause"],
};

const DATA = "Prove a flaw with the two test accounts, and never open a real customer's data on purpose. If some comes into view, stop there, copy nothing and call us.";

const ins = (on: boolean, text: string) => (on ? ` <ins>${text}</ins>` : "");
const swap = (on: boolean, from: string, to: string) => (on ? `<del>${from}</del> <ins>${to}</ins>` : from);

export interface View {
  state: State;
  /** The state before the last edit, so that the letter can say what changed. */
  before?: State;
  last?: EditId;
}

function effect(v: View): string {
  const n = moved(v.before!, v.state);
  if (n.length === 0) return "No step changes.";
  if (v.last === "signer" && v.state.has("signer")) return "No step is allowed.";
  if (n.length > 1) return `${n.length} steps change to: ${[...new Set(n.map((m) => WORD[m.to]))].join(" or ")}.`;
  return `Step ${STEPS.indexOf(n[0].step) + 1} changes from <b>${WORD[n[0].from]}</b> to <b>${WORD[n[0].to]}</b>.`;
}

export function render(v: View, off = false): string {
  const { state: s } = v;
  const button = (id: EditId) =>
    `<div class="edit"><button type="button" data-edit="${id}"${s.has(id) ? ' class="on"' : ""}${off ? " disabled" : ""}>${OFFER[id][s.has(id) ? 1 : 0]}</button>${
      v.last === id ? `<span role="status">${effect(v)}</span>` : ""
    }</div>`;

  const clauses: [string, string, EditId[]][] = [
    ["Who", "We, Kettles Ltd, own the web shop and authorize Plumb Testing Ltd to carry out a penetration test of it. The testers are Tansy Oake and Corin Vell. Their tests come from the addresses <code>203.0.113.16</code> to <code>203.0.113.19</code>.", []],
    ["Systems", `Only <code>shop.kettles.example</code>${s.has("staging") ? ", <ins><code>staging.kettles.example</code></ins>" : ""}${s.has("payhost") ? ", <ins><code>pay.larch.example</code></ins>" : ""}${s.has("helpdesk") ? ", <ins>and our help desk, by telephone</ins>" : ""}. No other machines, buildings or people.`, ["staging", "payhost"]],
    ["Other owners", `Nothing that belongs to another company, unless their written consent is attached.${ins(s.has("consent"), "Attached: consent of Larch Payments, 29 December.")}`, ["consent"]],
    ["When", `4 to 15 January 2027, Monday to Friday, 9:00 to 18:00 UK time.${ins(s.has("order"), "Attached: order form, \u201cday or evening\u201d.")}`, ["order"]],
    ["How", `Testing the web pages, by hand and with tools, and guessing the passwords of the two test accounts we give you. No overloading. ${swap(s.has("helpdesk"), "No deceiving of staff.", "Callers to the help desk may pose as colleagues.")} Ask first about anything else.`, ["helpdesk"]],
    ["Customers' data", s.has("data") ? `<del>${DATA}</del>` : DATA, ["data"]],
    ["Findings", "Call us the same day about a flaw that can't wait. Keep notes and findings encrypted, send them to the director only, and destroy your copies 30 days after the report.", []],
    ["Stop and call", "If something breaks, or there are signs of a real intruder, stop and call the duty manager, day or night: 01632&nbsp;960118. If there is no answer, call the director: 01632&nbsp;960142. Both know about this test, and so do the people who run the shop. We may stop it at any time.", []],
  ];

  const letter = `<div class="sheet"><p class="head"><b>Kettles Ltd</b><span>30 December 2026</span></p>
<p class="subject">Authorization to test our web shop</p>
<ol>${clauses.map(([name, text, edits]) => `<li><b>${name}.</b> ${text}${edits.map(button).join("")}</li>`).join("")}</ol>
<p class="signed">Signed: ${swap(s.has("signer"), "the managing director of Kettles Ltd", "the agency that built the web shop")}, and the director of Plumb Testing Ltd</p>${button("signer")}</div>`;

  const rows = STEPS.map((step) => {
    const now = judge(step, s);
    const was = v.before && v.last ? judge(step, v.before) : now;
    const changed = was.say !== now.say;
    const by = now.clause === 0 ? now.why : now.clause === 1 ? `signature: ${now.why}` : `clause ${now.clause}: ${now.why}`;
    return `<li class="${now.say}${changed ? " changed" : ""}"><span class="what">${step.what}</span><span class="say">${MARK[now.say]}<b>${WORD[now.say]}</b> <span>${by}</span></span></li>`;
  }).join("");

  const n = (say: Say) => STEPS.filter((x) => judge(x, s).say === say).length;
  return `<div class="cols"><section aria-label="The letter">${letter}</section>
<section aria-label="The planned steps"><p class="plan"><b>Ten planned steps</b><span>${n("yes")} allowed, ${n("ask")} ask first, ${n("no")} not allowed</span></p><ol class="steps">${rows}</ol></section></div>
<p class="made">The companies, people, addresses and phone numbers are made up. Steps without a time take place in working hours.</p>`;
}


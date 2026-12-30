// Browser side: a typed line, a tapped request or a revision in the log goes
// to the session, and the three parts are drawn again.

import { define, enable, part } from "#lib/figure.ts";
import type { Server } from "./model.ts";
import { footHtml, logHtml, pastHtml, picksHtml } from "./render.ts";
import { Session, type Kind } from "./session.ts";
import { esc } from "#lib/format.ts";

define("rv-console", (root) => {
  const kind = root.dataset.kind as Kind;
  const line = part<HTMLInputElement>(root, "line");
  const log = part(root, "log");
  let session = new Session(kind);
  const typed: string[] = [];
  let back = 0;

  const draw = () => {
    const focus = root.contains(document.activeElement) ? (document.activeElement as HTMLButtonElement) : null;
    const { name, value } = focus ?? {};
    log.innerHTML = logHtml(kind, session);
    part(root, "past").innerHTML = pastHtml(kind, session);
    part(root, "foot").innerHTML = footHtml(kind, session);
    part(root, "picks").innerHTML = picksHtml(session.picks(kind));
    for (const r of root.querySelectorAll<HTMLInputElement>('[name="server"]')) r.checked = r.value === session.server;
    enable(root);
    log.scrollTop = kind === "save" ? log.scrollHeight : 0;
    // A tapped button was drawn again: keep the keyboard where it was.
    if (focus && !focus.isConnected) {
      const all = [...root.querySelectorAll<HTMLButtonElement>(`button[name="${name}"]`)];
      (all.find((b) => b.value === value) ?? all[0] ?? line).focus({ preventScroll: true });
    }
  };
  const send = (text: string) => {
    const no = session.run(text);
    const say = part(root, "say");
    say.innerHTML = no ? `${esc(no.error)}${no.suggest.length ? ` Try <span class="rv-picks">${picksHtml(no.suggest)}</span>` : ""}` : "";
    draw();
    return !no;
  };

  part(root, "form").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = line.value.trim();
    if (text && typed.at(-1) !== text) typed.push(text);
    back = 0;
    if (send(text)) line.value = "";
  });
  line.addEventListener("keydown", (event) => {
    if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || !typed.length) return;
    event.preventDefault();
    back = Math.max(0, Math.min(typed.length, back + (event.key === "ArrowUp" ? 1 : -1)));
    line.value = back ? typed[typed.length - back] : "";
  });
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="pick"], button[name="from"]');
    if (!b || !root.contains(b)) return;
    send(b.name === "from" ? `watch rv=${b.value}` : b.value);
  });
  root.addEventListener("change", (event) => {
    const r = event.target as HTMLInputElement;
    if (r.name !== "server") return;
    session.server = r.value as Server;
    // Put the last question to the other server straight away.
    if (session.lastRead) session.send(session.lastRead);
    draw();
  });
  draw();

  return {
    /** Lines separated by ";", with "fresh", "cache" and "etcd" among them. */
    apply(state) {
      for (const step of state.split(";").map((x) => x.trim())) {
        if (step === "fresh") session = new Session(kind);
        else if (step === "cache" || step === "etcd") session.server = step;
        else session.run(step);
      }
      part(root, "say").textContent = "";
      draw();
    },
    target: () => part(root, "past"),
  };
});

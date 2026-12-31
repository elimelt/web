// Browser side. With a fixed chance the slider redraws the whole run; live, it
// steers the slots still to come.

import { define, enable, part } from "#lib/figure.ts";
import { Channel, FIXED, LIVE_FROM, ODDS, type Rule, SLOTS, play } from "./model.ts";
import { SAY, SEED, aimKey, crowdKey, crowdSvg, oddsText, score, stripSvg } from "./render.ts";

const PACE = 110; // ms for one slot

define("aloha-channel", (root) => {
  const slider = part<HTMLInputElement>(root, "aim");
  const run = part<HTMLButtonElement>(root, "run");
  const ten = part<HTMLButtonElement>(root, "ten");
  const rules = [...root.querySelectorAll<HTMLButtonElement>('button[name="rule"]')];
  let rule: Rule = "fixed";
  let channel = play("fixed", SEED);
  let aims: number[] = [];
  let timer = 0;

  const odds = () => ODDS[Number(slider.value)];
  const say = (text: string) => {
    // Written only when it changes, so that it is read out once.
    if (part(root, "say").textContent !== text) part(root, "say").textContent = text;
  };
  const draw = () => {
    const covered = rule === "you" && !channel.done;
    part(root, "strip").innerHTML = stripSvg(channel);
    part(root, "crowd").innerHTML = crowdSvg(channel, aims, covered);
    part(root, "score").innerHTML = score(channel, covered);
    part(root, "crowdkey").textContent = crowdKey(covered);
    part(root, "aimkey").textContent = aimKey(rule, odds());
    part<HTMLOutputElement>(root, "odds").value = oddsText(odds());
    slider.setAttribute("aria-valuetext", oddsText(odds()));
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
    run.textContent = channel.done ? "Run again" : "Continue";
    ten.hidden = rule !== "you" || channel.done;
  };
  const advance = (slots: number) => {
    for (let i = 0; i < slots && !channel.done; i++) {
      aims.push(odds());
      channel.step("you", odds());
    }
    if (channel.done) {
      stop();
      say(`Stations still waiting: ${channel.stations.length}. The shared count leaves ${play("estimate", SEED).stations.length}, backoff ${play("backoff", SEED).stations.length}.`);
    }
    draw();
  };
  const go = () => {
    if (channel.done) fresh();
    timer = window.setInterval(() => advance(1), PACE);
    run.textContent = "Pause";
    ten.hidden = true;
  };
  const fresh = () => {
    channel = new Channel(SEED);
    aims = [];
    // Live, the quiet slots before the crowd are played at once.
    if (rule === "you") advance(LIVE_FROM);
    say(SAY[rule]);
  };
  const set = (next: Rule) => {
    rule = next;
    for (const b of rules) b.setAttribute("aria-pressed", String(b.value === rule));
    root.classList.toggle("ac-auto", rule === "estimate" || rule === "backoff");
    slider.disabled = rule === "estimate" || rule === "backoff";
    root.classList.toggle("ac-you", rule === "you");
    part(root, "aimrow").hidden = rule === "backoff";
    fresh();
    if (rule !== "you") {
      while (!channel.done) {
        if (rule === "estimate") aims.push(channel.count);
        if (rule === "fixed") aims.push(odds());
        channel.step(rule, odds());
      }
    }
    stop();
    draw();
  };

  enable(root);
  for (const b of rules)
    b.addEventListener("click", () => {
      set(b.value as Rule);
      if (rule === "you") go();
    });
  slider.addEventListener("input", () => (rule === "you" ? draw() : set("fixed")));
  run.addEventListener("click", () => (timer ? stop() : go()));
  ten.addEventListener("click", () => advance(10));
  slider.value = String(ODDS.indexOf(FIXED));
  set("fixed");
  return {
    /** A rule's name, or a fixed chance as its odds. */
    apply(state) {
      if (Number(state)) {
        slider.value = String(ODDS.indexOf(Number(state)));
        set("fixed");
      } else {
        set(state as Rule);
        if (rule === "you") go();
      }
    },
    target: () => part(root, "strip"),
  };
});

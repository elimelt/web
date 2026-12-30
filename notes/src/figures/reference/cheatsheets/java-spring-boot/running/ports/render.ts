import { DEV, PLACES, START, port, status, type Place } from './model.ts';

const GROUPS = [
  ['start', 'Typed when you start it'],
  ['dir', 'In the directory you start it from'],
  ['jar', 'Inside the jar'],
] as const;

const row = (p: Place, set: number) => {
  const s = status(set, p);
  return `<label data-bit="${p.bit}" data-status="${s}"><input type="checkbox" value="${p.bit}"${set & p.bit ? ' checked' : ''} disabled><code>${p.code}</code>${p.group === 'start' ? '' : `<span class="holds">${p.port}</span>`}<span class="status">${s === 'off' ? '' : s}</span></label>`;
};

export const line = (set: number) => `Tomcat started on port <b>${port(set)}</b>`;

export function render(set = START): string {
  const groups = GROUPS.map(([id, title]) =>
    `<fieldset><legend>${title}</legend>${PLACES.filter((p) => p.group === id).reverse().map((p) => row(p, set)).join('')}</fieldset>`);
  return `<label class="profile"><input type="checkbox" value="${DEV}"${set & DEV ? ' checked' : ''} disabled><span>with <code>--spring.profiles.active=dev</code></span></label>
${groups.join('\n')}
<output>${line(set)}</output>`;
}

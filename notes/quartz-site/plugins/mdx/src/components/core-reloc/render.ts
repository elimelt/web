// Markup for the CO-RE relocation figure. Buttons pick one field access from
// core.bpf.c and the kernel the program is loaded on. A table gives each
// relocation's immediate as compiled and after relocation for both kernels,
// and below it the steps libbpf takes for the chosen kernel: the local spec,
// the target candidate, the member path found by name, and the patched
// instruction. Everything is computed by model.ts from the BTF member lists.

import { esc } from "../../shared/format";
import { DATA } from "./data";
import { ACCESSES, KERNELS, KERNEL_LABEL, RELOS, accessById, hex, relocate, type Kernel, type Result } from "./model";

export interface Props {
  /** tgid | ppid | comm | total_vm | ino | exists */
  access?: string;
  caption?: string;
}

export interface State {
  access: string;
  kernel: Kernel;
}

const SHORT: Record<string, string> = {
  tgid: "t->tgid",
  ppid: "t->real_parent->tgid",
  comm: "t->comm",
  total_vm: "t->mm->total_vm",
  ino: "t->mm->exe_file->f_inode->i_ino",
  exists: "inode.i_atime_sec exists?",
};

export function stateFrom(props: Props): State {
  const access = ACCESSES.some((a) => a.id === props.access) ? (props.access as string) : "ppid";
  return { access, kernel: "6.8" };
}

const int = (n: number): string => n.toLocaleString("en-US");
const reloName = (r: Result): string => `${r.relo.struct}.${r.relo.field}`;
const immText = (r: Result): string => (Number.isNaN(r.imm) ? "fails" : r.relo.kind === "field_exists" ? String(r.imm) : int(r.imm));

export function summaryHtml(s: State): string {
  const a = accessById(s.access);
  const rows = a.relos.map((n) => {
    const relo = RELOS[n];
    const res = KERNELS.map((k) => relocate(relo, k));
    const before = res[0].before;
    const cells = res
      .map((r) => {
        const changed = r.imm !== before;
        return `<td class="cor-num${r.kernel === s.kernel ? " cor-sel" : ""}${changed ? " cor-changed" : ""}">${immText(r)}</td>`;
      })
      .join("");
    return `<tr><td><span class="cor-insn">insn ${relo.insn}</span> <code>${esc(`${relo.struct}.${relo.field}`)}</code></td><td class="cor-num">${relo.kind === "field_exists" ? "1" : int(before)}</td>${cells}</tr>`;
  });
  const head = KERNELS.map((k) => `<th class="cor-num${k === s.kernel ? " cor-sel" : ""}">${esc(KERNEL_LABEL[k])}</th>`).join("");
  return `<div class="cor-scroll"><table class="cor-table"><thead><tr><th>Relocation</th><th class="cor-num">As compiled</th>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

function pathHtml(r: Result): string {
  const rows = r.match.hops.map((h) => {
    const name = h.name ? `<code>${esc(h.name)}</code>` : `<span class="cor-anon">(anonymous)</span>`;
    return `<tr><td>${esc(h.container)}</td><td class="cor-num">${h.index}</td><td>${name}<span class="cor-type">${esc(h.type)}, ${int(h.size)} B</span></td><td class="cor-num">${int(h.bitOffset)}</td><td class="cor-num">${int(h.cumulative)}</td></tr>`;
  });
  return `<div class="cor-scroll"><table class="cor-table cor-path"><thead><tr><th>In</th><th class="cor-num">Index</th><th>Member</th><th class="cor-num">Bit offset</th><th class="cor-num">Byte offset</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

function stepsHtml(r: Result): string {
  const st = r.target;
  const kernelName = KERNEL_LABEL[r.kernel];
  const reg = r.relo.reg;
  const steps: string[] = [];
  steps.push(
    `<li><span class="cor-step">Local spec.</span> In the program's BTF, <code>[${r.localId}] struct ${esc(reloName(r))}</code> has access string <code>${r.local.spec}</code>, at byte ${int(r.local.offset)} of the struct as compiled.</li>`,
  );
  steps.push(
    `<li><span class="cor-step">Candidate.</span> ${esc(kernelName)} has one struct named <code>${esc(r.relo.struct)}</code>, type <code>[${r.targetId}]</code>: ${int(st.size)} bytes, ${int(st.count)} top-level members.</li>`,
  );
  if (r.spec) {
    steps.push(
      `<li><span class="cor-step">Match by name.</span> ${int(r.match.compared)} member names compared to reach <code>${esc(r.relo.field)}</code>${r.match.hops.length > 1 ? ", inside an anonymous member" : ""}; the field types are compatible.${pathHtml(r)}</li>`,
    );
    steps.push(`<li><span class="cor-step">Target spec.</span> <code>${r.spec.spec}</code> at byte ${int(r.spec.offset)}.</li>`);
  } else {
    steps.push(
      `<li><span class="cor-step">Match by name.</span> None of the ${int(r.match.compared)} member names in <code>struct ${esc(r.relo.struct)}</code>, including those inside its anonymous members, is <code>${esc(r.relo.field)}</code>, so the candidate does not match and no target spec exists.</li>`,
    );
  }
  const after = Number.isNaN(r.imm) ? "the load fails" : `<code>${reg} = ${hex(r.imm)}</code> (${r.relo.kind === "field_exists" ? r.imm : int(r.imm)})`;
  const same = r.imm === r.before;
  steps.push(
    `<li><span class="cor-step">Patch.</span> Instruction ${r.relo.insn}, <code>${reg} = ${hex(r.before)}</code> (${r.relo.kind === "field_exists" ? r.before : int(r.before)}), becomes ${after}${same ? ", unchanged" : ""}.</li>`,
  );
  return steps.join("");
}

export function detailHtml(s: State): string {
  const a = accessById(s.access);
  return a.relos
    .map((n) => {
      const r = relocate(RELOS[n], s.kernel);
      const kind = r.relo.kind === "field_exists" ? "field_exists" : "byte_off";
      return `<section class="cor-relo"><h4 class="cor-h">Relocation ${r.relo.n}: <code>${esc(reloName(r))}</code> <span class="cor-kind">${kind}</span></h4><ol class="cor-steps">${stepsHtml(r)}</ol></section>`;
    })
    .join("");
}

export function bodyHtml(s: State): string {
  const a = accessById(s.access);
  const note = a.id === "ppid" ? `<p class="cor-note">The second read reuses the register that relocation 0 set, so <code>tgid</code> is relocated once for both reads.</p>` : "";
  return `<p class="cor-code"><code>${esc(a.code)}</code></p>${summaryHtml(s)}${note}${detailHtml(s)}`;
}

const pressed = (on: boolean): string => `aria-pressed="${on}"`;

export function render(props: Props): string {
  const s = stateFrom(props);
  const accessButtons = ACCESSES.map((a) => `<button type="button" class="cor-btn cor-access" data-access="${a.id}" ${pressed(a.id === s.access)} disabled><code>${esc(SHORT[a.id])}</code></button>`).join("");
  const kernelButtons = KERNELS.map((k) => `<button type="button" class="cor-btn cor-kernel" data-kernel="${k}" ${pressed(k === s.kernel)} disabled>${esc(KERNEL_LABEL[k])}</button>`).join("");
  const caption =
    props.caption ??
    `libbpf's CO-RE relocation of the field reads in core.bpf.c, compiled against a vmlinux.h from Linux 6.18. The offsets are computed in the page from the member lists of the two kernels' BTF (${int(DATA.kernels["6.18"].bytes)} and ${int(DATA.kernels["6.8"].bytes)} bytes); the tests check them against libbpf's own relocation log for each kernel.`;
  return `<figure class="cor" data-state="${esc(JSON.stringify(s))}">
<div class="cor-controls">
<div class="cor-group" role="group" aria-label="Field read"><span class="cor-clabel">Read</span>${accessButtons}</div>
<div class="cor-group" role="group" aria-label="Kernel the program is loaded on"><span class="cor-clabel">Load on</span>${kernelButtons}</div>
</div>
<div data-part="body">${bodyHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

// The first switch, twice: once as add sets it, once as addi does.
const panel = (dx: number, asm: string, imm: boolean, left: string, sum: string) => `<g transform="translate(${dx} 0)">
<text class="asm" x="0" y="14">${asm}</text>
<g class="${imm ? "idle" : "on"}"><polyline points="78,56 78,72"/></g><g class="${imm ? "on" : "idle"}"><polyline points="122,56 122,72"/></g>
<text class="${imm ? "off" : ""}" x="78" y="50" text-anchor="middle">a1</text><text class="${imm ? "" : "off"}" x="122" y="50" text-anchor="middle">4</text>
<polygon class="unit" points="62,72 138,72 128,90 72,90"/><polyline class="arm" points="${imm ? "122" : "78"},72 100,90"/>
<text class="line" x="138" y="86">BSel</text>
<g class="on"><polyline points="100,90 100,106"/><polyline points="24,56 24,106"/></g><text x="24" y="50" text-anchor="middle">a0</text>
<polygon class="unit" points="4,106 46,106 62,118 78,106 120,106 100,144 24,144"/><text x="62" y="136" text-anchor="middle">+</text>
<g class="on"><polyline points="62,144 62,160"/></g><text x="62" y="174" text-anchor="middle">${left} ← ${sum}</text></g>`;

export const render = (): string =>
  `<svg viewBox="0 0 356 180" role="img" aria-label="An adder whose second input comes through a multiplexer: from register a1 for add, from the number 4 in the instruction for addi">${panel(0, "add a1, a0, a1", false, "a1", "a0 + a1")}${panel(190, "addi a0, a0, 4", true, "a0", "a0 + 4")}</svg>`;

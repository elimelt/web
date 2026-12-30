// A still picture: two turns of the loop beside the table of requested lines,
// just after the first four loads have been issued.

const LISTS = ["a", "b", "c", "d"];

const rows = [0, 1].flatMap((turn) =>
  LISTS.map((p, i) => {
    const slot = turn * 4 + i + 1;
    const code = `<td class="fs-code"><code>${p} = ${p}-&gt;next</code></td>`;
    const head = i === 0 ? `<th scope="rowgroup" rowspan="4">Turn ${turn + 1}</th>` : "";
    return turn === 0
      ? `<tr>${head}${code}<td class="fs-way">→</td><td class="fs-slot fs-used"><span>${slot}</span> a node of list ${p}</td></tr>`
      : `<tr class="fs-later">${head}${code}<td class="fs-way"></td><td class="fs-slot"><span>${slot}</span> free</td></tr>`;
  }).join(""),
);

export const render = (): string =>
  `<table><thead><tr><th></th><th scope="col">Loads</th><th></th><th scope="col">Slots: the line requested</th></tr></thead>
<tbody>${rows.slice(0, 4).join("")}</tbody><tbody>${rows.slice(4).join("")}</tbody>
<tbody><tr><td colspan="3"></td><td class="fs-slot fs-more"><span>9</span> and more</td></tr></tbody></table>
<p>The slots just after the first four loads were issued. The loads of turn 2 can't be issued yet, because each needs an address that turn 1 is still loading.</p>`;

// Lets notes that still use a figure of the old site run on this one. Writes a
// small Astro component for each figure in quartz-site/plugins/mdx, unchanged
// otherwise. Goes away with the last old figure.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const old = path.join(root, "quartz-site/plugins/mdx/src");
const out = path.join(root, "src/legacy/generated");
rmSync(out, { recursive: true, force: true });
if (existsSync(old)) {
  mkdirSync(out, { recursive: true });
  const up = "../../../quartz-site/plugins/mdx/src";
  const figure = readFileSync(path.join(old, "shared/figure.scss"), "utf8");
  writeFileSync(path.join(out, "_mixins.scss"), figure.replace(/^(\.mdx-component|:root|\[saved-theme="dark"\]) \{[\s\S]*?^\}\n/gm, ""));
  let n = 0;
  for (const dir of readdirSync(path.join(old, "components"))) {
    const at = path.join(old, "components", dir);
    const tag = /^export const tag = "([A-Za-z0-9]+)";$/m.exec(readFileSync(path.join(at, "component.ts"), "utf8"))[1];
    const style = existsSync(path.join(at, "style.scss"));
    const client = existsSync(path.join(at, "client.ts"));
    if (style) writeFileSync(path.join(out, `${dir}.scss`), `@use "./mixins" as *;\n${readFileSync(path.join(at, "style.scss"), "utf8")}`);
    writeFileSync(
      path.join(out, `${tag}.astro`),
      `---
import { render } from "${up}/components/${dir}/component.ts";
import "../figure.css";
${style ? `import "./${dir}.scss";\n` : ""}const html = render(Astro.props as never);
const live = ${client} && !/^\\s*<[a-z][^>]*\\sdata-mdx-static[\\s=>]/.test(html);
---
<div class="mdx-component" data-legacy={live ? "${dir}" : undefined} set:html={html} />
${client ? `<script>
  import { mount } from "${up}/components/${dir}/client.ts";
  for (const el of document.querySelectorAll<HTMLElement>('[data-legacy="${dir}"]')) mount(el);
</script>\n` : ""}`,
    );
    n++;
  }
  console.log(`${n} figures of the old site wrapped`);
}

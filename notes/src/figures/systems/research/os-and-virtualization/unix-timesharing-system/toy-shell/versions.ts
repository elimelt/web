// The shell as it grows. Each step only adds lines to the one before, so the
// lines a feature costs can be counted. unix-timesharing-system-experiments/
// record.ts compiles these same texts with gcc, and sh.c there is the last.

const PLAIN = `int main(void) {
  char line[256], *arg[256], *w;
  int n = 0, pid;
  for (;;) {
    write(1, "% ", 2);
    if (!fgets(line, 256, stdin)) return 0;
    pid = fork();
    if (pid == 0) {
      for (w = strtok(line, " \\n"); w;
           w = strtok(0, " \\n")) {
        arg[n++] = w;
      }
      if (n == 0) _exit(0);
      arg[n] = 0;
      execvp(arg[0], arg);
      perror(arg[0]);
      _exit(127);
    }
    while (wait(0) != pid) ;
  }
}`;

/** Puts lines in front of the first line that holds the given text. */
function add(source: string, before: string, lines: string): string {
  const all = source.split("\n");
  const at = all.findIndex((l) => l.includes(before));
  if (at < 0) throw new Error(before);
  all.splice(at, 0, ...lines.split("\n"));
  return all.join("\n");
}

const OUT = `        if (*w == '>') {
          close(1);
          creat(w + 1, 0644);
          continue;
        }`;
const IN = `        if (*w == '<') {
          close(0);
          open(w + 1, O_RDONLY);
          continue;
        }`;
const PIPE = `        if (*w == '|') {
          pipe(p);
          if (fork() == 0) {
            close(1); dup(p[1]);
            close(p[0]); close(p[1]);
            break;
          }
          close(0); dup(p[0]);
          close(p[0]); close(p[1]);
          n = 0;
          continue;
        }`;
const CD_CHILD = `      if (strcmp(arg[0], "cd") == 0) {
        chdir(arg[1]);
        _exit(0);
      }`;
const CD = `    if (strncmp(line, "cd ", 3) == 0) {
      line[strlen(line) - 1] = 0;
      chdir(line + 3);
      continue;
    }`;

const out = add(PLAIN, "arg[n++]", OUT);
const both = add(out, "arg[n++]", IN);
const amp = add(add(both, "arg[n++]", "        if (*w == '&') continue;"), "while (wait", "    if (strchr(line, '&')) continue;");
const cd = add(amp, "pid = fork", CD);
const pipe = add(add(cd, "arg[n++]", PIPE), "for (;;)", "  int p[2];");

// The reader of the pipe forgets to close its two spare descriptors.
const leaky = pipe.replace("dup(p[0]);\n          close(p[0]); close(p[1]);", "dup(p[0]);");

export const VERSIONS: Record<string, string> = { plain: PLAIN, out, both, amp, cdchild: add(amp, "execvp", CD_CHILD), cd, pipe, leaky };

/** Numbers of the lines, from 1, that aren't in the first shell: what is left
 *  over from the longest run of lines that both have in the same order. */
export function added(source: string, than = PLAIN): Set<number> {
  const a = than.split("\n");
  const b = source.split("\n");
  const news = new Set<number>();
  if (b.length > 500) return news;
  const best = a.map(() => new Uint16Array(b.length + 1)).concat([new Uint16Array(b.length + 1)]);
  const at = (i: number, j: number): number => (i < 0 || j < 0 ? 0 : best[i][j]);
  a.forEach((x, i) => b.forEach((y, j) => (best[i][j] = x === y ? at(i - 1, j - 1) + 1 : Math.max(at(i - 1, j), at(i, j - 1)))));
  let i = a.length - 1;
  for (let j = b.length - 1; j >= 0; ) {
    if (i >= 0 && a[i] === b[j]) i--, j--;
    else if (i >= 0 && at(i - 1, j) > at(i, j - 1)) i--;
    else news.add(j-- + 1);
  }
  return news;
}

export const FILES: Record<string, string> = {
  names: "ritchie\nthompson\nmcilroy\nossanna\nmorris\n",
  cmds: "cat names\nls src\n",
  "src/sh.c": "int main(void) {\n",
  "src/ls.c": "int main(void) {\n",
};

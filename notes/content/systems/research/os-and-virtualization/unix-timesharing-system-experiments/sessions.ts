// What is typed to which version of the shell, by the recorder and by the test.
export const SESSIONS: [version: string, lines: string[]][] = [
  ["plain", ["ls", "ls >there", "nosuch", "", "sleep 0 &"]],
  ["out", ["ls >there", "cat there", "wc -l <names", "ls nosuch >there", "ls >nosuch/x"]],
  ["both", ["wc -l <names", "sort <names >sorted", "head -n 1 sorted", "sh <cmds", "cat <nosuch"]],
  ["amp", ["ls >there &", "cat there", "sleep 0.3 &", "ls", "sh <cmds"]],
  ["cdchild", ["cd src", "ls", "pwd"]],
  ["cd", ["cd src", "ls", "pwd", "cd nosuch", "cd ..", "pwd"]],
  ["pipe", ["ls | wc -l", "ls | sort -r | head -n 2", "sort <names | head -n 2 >two", "cat two", "ls | wc -l &", "nosuch | wc -c", "ls >f | wc -l", "cat f"]],
];

/** Programs that end with a number, to hold the page's C against gcc's. */
export const SUMS: string[] = [
  "int i, s = 0; for (i = 0; i < 10; i++) { if (i == 3) continue; if (i == 7) break; s += i; } _exit(s);",
  "int a[5], *q = a, i; for (i = 0; i < 5; i++) *q++ = i * i; _exit(a[4] + (q - a) * 10);",
  "char s[8], *p; strcpy(s, \"unix\"); p = strchr(s, 'i'); *p = 'I'; _exit(strlen(p) * 50 + (s[2] == 'I'));",
  "int x = 5; x <<= 2; x |= 1; x ^= 6; x = x % 7 ? -x : x; _exit(x & 255);",
  "int i = 3, j; j = i++ + ++i; _exit(j * 10 + (i > 4 && i < 6 || 0));",
  "char c = 200; int n = c; _exit(n < 0);",
  "int n = 0; do { n = n + 3; } while (n < 20); while (n) { n--; if (n % 5 == 0) break; } _exit(n);",
  "char t[16], *w; int k = 0; strcpy(t, \" a  bc d\"); for (w = strtok(t, \" \"); w; w = strtok(0, \" \")) k = k * 4 + strlen(w); _exit(k);",
  "_exit(1 + 2 * 3 - 4 / 2 % 3 + (7 >> 1) + (~0 == -1) + !5);",
  "int p[2], a, b; a = pipe(p); b = dup(p[1]); close(p[0]); _exit(a + b * 10 + dup(b));",
  "char *v[3]; v[0] = \"ab\"; v[1] = \"b\"; v[2] = 0; int n = 0; while (v[n]) n++; _exit(n * 10 + (strcmp(v[0], v[1]) < 0) + sizeof(int));",
];

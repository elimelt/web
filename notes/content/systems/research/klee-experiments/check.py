"""Builds expand.c, runs it on every argument, and records what the page and
its figure's test use. Needs gcc with AddressSanitizer. `check.py 4` adds
arguments of four characters: 268 million runs, a few minutes.

two-characters.txt  a letter per argument, first character across, second
                    down: the path it takes, upper case if it reads too far
lines.json          for safe arguments, the lines of expand.c that ran (gcov)
"""
import json, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'expand.c')
MAIN = '''#include <stdlib.h>
#include <string.h>
void expand(const char *s, char *out);
int main(int n, char **v) {
  static char out[4096];
  for (int i = 1; i < n; i++) { char *s = strdup(v[i]); expand(s, out); free(s); }
}'''

def run(*cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)

with tempfile.TemporaryDirectory() as d:
    def gcc(*a):
        r = run('gcc', *a, cwd=d)
        assert r.returncode == 0, r.stderr
    open(f'{d}/main.c', 'w').write(MAIN)
    # -O0: an optimiser may fold the two tests in octal() into one.
    gcc('-O0', '-fsanitize-coverage=trace-pc', '-c', SRC, '-o', 'expand.o')
    gcc('-O2', f'{HERE}/paths.c', 'expand.o', '-o', 'paths')
    for n in range(1, int(sys.argv[1]) + 1 if len(sys.argv) > 1 else 4):
        print(run(f'{d}/paths', str(n)).stdout.strip())

    rows = [l.split() for l in run(f'{d}/paths', '2', 'member').stdout.splitlines()]
    letter = [chr((65 if crash == '1' else 97) + int(p)) for p, crash in rows]
    with open(f'{HERE}/two-characters.txt', 'w') as f:
        for second in range(128):
            f.write(''.join(letter[first * 128 + second] for first in range(128)) + '\n')

    gcc('-O0', '-g', '-fsanitize=address', 'main.c', SRC, '-o', 'asan')
    for arg in ('[', '[[', 'a[', '[a-', '[a-z'):
        err = run(f'{d}/asan', arg).stderr
        what, line = re.search(r'AddressSanitizer: (\S+)', err)[1], re.search(r'#0 .*expand\.c:(\d+)', err)[1]
        print(f'{arg!r}: {what}, expand.c:{line}')

    gcc('-O0', '--coverage', 'main.c', SRC, '-o', 'cov')
    def ran(*args):
        for f in os.listdir(d):
            if f.endswith('.gcda'): os.remove(f'{d}/{f}')
        assert run(f'{d}/cov', *args, cwd=d).returncode == 0
        run('gcov', '-o', d, 'cov-expand.gcda', cwd=d)
        hit, missed = [], []
        for l in open(f'{d}/expand.c.gcov'):
            count, line = l.split(':')[:2]
            count = count.strip().rstrip('*')
            if count.isdigit(): hit.append(int(line))
            elif set(count) & set('#='): missed.append(int(line))
        return hit, missed
    lines = {a: ran(a)[0] for a in ('', 'a', 'aa', 'a\\', '[a', '[\\', '\\', '\\a', '\\0', '\\!')}
    json.dump(lines, open(f'{HERE}/lines.json', 'w'), indent=1)
    tests = ('a', r'\n', r'\101', '[a', '[a-c]')
    print('lines missed by', *tests, ran(*tests)[1])

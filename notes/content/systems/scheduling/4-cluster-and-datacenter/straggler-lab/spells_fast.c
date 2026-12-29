/* The scheduler of spells.py's run(), in C, so that long streams finish.
 * test_spells.py checks that both give the same schedule.
 *
 * Reads one world from stdin (policy, jobs, arrivals, sizes, spells) and
 * prints: units worked, copies, copies won, then every job's finishing tick.
 */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { W = 12, K = 24, FULL = 20, SLOW = 4, REPORT = 13, MIN_AGE = 33, CAP = 1 };
enum { NONE, BACKUP, LATE, RULE, IDLE }; /* IDLE: the rule, and never while a task waits */

typedef struct { int task, worker, start, spec, real, done, report, end, won; } Run;
typedef struct { int job, units, finished, n; int run[2]; } Task;

static Run *runs; static Task *tasks; static int nruns;
static double sum[W]; static int cnt[W]; /* rates of the runs that won, by machine */

static int up(const void *a, const void *b) { double x = *(double *)a, y = *(double *)b; return (x > y) - (x < y); }
static double quantile(double *xs, int n, double q) {
    qsort(xs, n, sizeof *xs, up);
    double pos = q * (n - 1); int lo = (int)pos, hi = lo + 1 < n ? lo + 1 : n - 1;
    return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo);
}
static double rate(const Run *a) { return (double)a->done / tasks[a->task].units / (a->report - a->start); }

/* The one live run of an unfinished task that has no copy yet, or null. */
static Run *alone(Task *t) {
    Run *only = 0; int n = 0;
    if (t->finished >= 0) return 0;
    for (int i = 0; i < t->n; i++) if (runs[t->run[i]].end < 0) { only = &runs[t->run[i]]; n++; }
    return n == 1 ? only : 0;
}

static int pick(int policy, int job, int w, int now, int *busy) {
    int best = -1, first = 0;
    if (policy == BACKUP) {
        for (int i = job * K; i < job * K + K; i++) {
            Run *a = alone(&tasks[i]);
            if (a && a->worker != w && (best < 0 || a->start < first)) { best = i; first = a->start; }
        }
        return best;
    }
    if (policy != LATE) return -1;
    int any = 0, copies = 0;
    for (int i = job * K; i < job * K + K; i++) { Run *a = alone(&tasks[i]); any |= a && a->worker != w; }
    for (int m = 0; m < W; m++) copies += busy[m] >= 0 && runs[busy[m]].spec;
    if (!any || copies >= CAP) return -1;
    double mean[W], all[W], mine = -1; int n = 0;
    for (int m = 0; m < W; m++) {
        double s = sum[m]; int c = cnt[m];
        if (busy[m] >= 0 && runs[busy[m]].report > runs[busy[m]].start) { s += rate(&runs[busy[m]]); c++; }
        if (!c) continue;
        mean[m] = s / c; all[n++] = mean[m];
        if (m == w) mine = mean[m];
    }
    if (mine >= 0 && n >= 2 && mine < quantile(all, n, 0.25)) return -1;
    double rs[2 * K]; n = 0;
    for (int i = job * K; i < job * K + K; i++) for (int j = 0; j < tasks[i].n; j++) {
        Run *a = &runs[tasks[i].run[j]];
        if (a->end >= 0 && !a->won) continue;
        if (a->end >= 0) rs[n++] = 1.0 / (a->end - a->start);
        else if (a->report > a->start) rs[n++] = rate(a);
    }
    if (!n) return -1;
    double slow = quantile(rs, n, 0.25), most = -1;
    for (int i = job * K; i < job * K + K; i++) {
        Run *a = alone(&tasks[i]);
        if (!a || a->worker == w || now - a->start < MIN_AGE || a->report == a->start) continue;
        double r = rate(a), left = (1 - (double)a->done / tasks[i].units) / r;
        if (r < slow && left > most) { best = i; most = left; }
    }
    return best;
}

int main(void) {
    int policy, J;
    if (scanf("%d %d", &policy, &J) != 2) return 1;
    double *arrival = malloc(J * sizeof *arrival);
    tasks = calloc((size_t)J * K, sizeof *tasks); runs = malloc((size_t)J * K * 2 * sizeof *runs);
    int *pending = calloc(J, sizeof *pending), *left = malloc(J * sizeof *left), *done = malloc(J * sizeof *done), *active = malloc(J * sizeof *active);
    for (int j = 0; j < J; j++) {
        if (scanf("%lf", &arrival[j]) != 1) return 1;
        left[j] = K; done[j] = -1;
        for (int i = 0; i < K; i++) { Task *t = &tasks[j * K + i]; t->job = j; t->finished = -1; if (scanf("%d", &t->units) != 1) return 1; }
    }
    int ns[W], at[W] = {0}, busy[W]; double *sp[W];
    for (int w = 0; w < W; w++) {
        if (scanf("%d", &ns[w]) != 1) return 1;
        sp[w] = malloc((2 * ns[w] + 1) * sizeof(double)); busy[w] = -1;
        for (int i = 0; i < 2 * ns[w]; i++) if (scanf("%lf", &sp[w][i]) != 1) return 1;
    }
    double last[100]; int seen = 0;
    int t = 0, arrived = 0, na = 0, todo = J, copies = 0, won = 0; long long units = 0;
    while (todo) {
        while (arrived < J && arrival[arrived] <= t) active[na++] = arrived++;
        double usual = -1;
        for (int w = 0; w < W; w++) {
            if (busy[w] >= 0 || !na) continue;
            int task = -1, copy = 0;
            if (policy >= RULE && seen >= 10) {
                if (usual < 0) { double c[100]; int n = seen < 100 ? seen : 100; memcpy(c, last, n * sizeof *c); usual = quantile(c, n, 0.5); }
                int waiting = 0; double most = 0;
                for (int k = 0; k < na; k++) waiting |= pending[active[k]] < K;
                for (int k = 0; k < na && !(waiting && policy == IDLE); k++) for (int i = active[k] * K; i < active[k] * K + K; i++) {
                    Run *a = alone(&tasks[i]);
                    if (!a || a->worker == w || a->report == a->start) continue;
                    double speed = (double)a->done / (a->report - a->start), rest = (tasks[i].units - a->done) / speed, fresh = tasks[i].units / usual;
                    if ((waiting ? 2 * fresh : fresh) < rest && rest - fresh > most) { task = i; most = rest - fresh; copy = 1; }
                }
            }
            for (int k = 0; k < na && task < 0; k++) {
                int j = active[k];
                if (pending[j] < K) task = j * K + pending[j]++;
                else if ((task = pick(policy, j, w, t, busy)) >= 0) copy = 1;
            }
            if (task < 0) continue;
            runs[nruns] = (Run){task, w, t, copy, 0, 0, t, -1, 0};
            tasks[task].run[tasks[task].n++] = nruns; busy[w] = nruns++; copies += copy;
        }
        t++;
        int ended[W], ne = 0;
        for (int w = 0; w < W; w++) {
            while (at[w] < ns[w] && sp[w][2 * at[w] + 1] <= t - 1) at[w]++;
            if (busy[w] < 0) continue;
            Run *a = &runs[busy[w]]; int need = tasks[a->task].units - a->real;
            int v = at[w] < ns[w] && sp[w][2 * at[w]] <= t - 1 ? SLOW : FULL;
            if (v > need) v = need;
            a->real += v; units += v;
            if ((t - a->start) % REPORT == 0) { a->done = a->real; a->report = t; }
            if (a->real >= tasks[a->task].units) ended[ne++] = busy[w];
        }
        for (int e = 0; e < ne; e++) {
            Run *a = &runs[ended[e]]; Task *x = &tasks[a->task];
            if (a->end >= 0) continue;
            a->end = t; a->won = 1; x->finished = t; won += a->spec;
            sum[a->worker] += 1.0 / (t - a->start); cnt[a->worker]++;
            last[seen++ % 100] = (double)x->units / (t - a->start);
            for (int i = 0; i < x->n; i++) { Run *o = &runs[x->run[i]]; if (o->end < 0 || o == a) { o->end = t; busy[o->worker] = -1; } }
            if (!--left[x->job]) { done[x->job] = t; todo--; }
        }
        if (ne) { int m = 0; for (int k = 0; k < na; k++) if (done[active[k]] < 0) active[m++] = active[k]; na = m; }
    }
    printf("%lld %d %d", units, copies, won);
    for (int j = 0; j < J; j++) printf(" %d", done[j]);
    puts("");
    return 0;
}

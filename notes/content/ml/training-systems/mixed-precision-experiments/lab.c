// A character model trained with its tensors rounded to 16-bit formats.
//   gcc -O3 -march=native lab.c -lm -o lab && ./lab TEXT SETTING SEED
// 16 characters in, the next one out: embeddings, three hidden layers of 192, SiLU.
// The arithmetic is FP32. q() rounds a finished tensor to the format under test, as if
// it had been written to memory: products add up in 32 bits unless the setting says not.
#include <immintrin.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { FP32, BF16, FP16 };
enum { C = 16, E = 24, H = 192, B = 256, L = 5, STEPS = 6000, HELD = 8192 };
typedef struct { const char *name; int fmt, master, scaling, sum16; } Setting;
static const Setting SETTINGS[] = {
    {"fp32", FP32, 1, 0, 0},         {"bf16", BF16, 1, 0, 0},        {"bf16-no-master", BF16, 0, 0, 0},
    {"fp16-no-master", FP16, 0, 1, 0}, {"fp16", FP16, 1, 1, 0},      {"fp16-no-scaling", FP16, 1, 0, 0},
    {"bf16-sums16", BF16, 1, 0, 1},  {"fp16-sums16", FP16, 1, 1, 1},
};
static Setting S;

// To the nearest number of the format, ties to even.
static void q(float *x, long n, int fmt) {
    if (fmt == BF16) {
        uint32_t *u = (uint32_t *)x;
        for (long i = 0; i < n; i++) u[i] = (u[i] + 0x7FFF + ((u[i] >> 16) & 1)) & 0xFFFF0000u;
    } else if (fmt == FP16) {
        long i = 0;
        for (; i + 8 <= n; i += 8) _mm256_storeu_ps(x + i, _mm256_cvtph_ps(_mm256_cvtps_ph(_mm256_loadu_ps(x + i), 0)));
        for (; i < n; i++) x[i] = _cvtsh_ss(_cvtss_sh(x[i], 0));
    }
}

static uint64_t state;
static uint64_t next(void) {  // splitmix64
    uint64_t z = (state += 0x9e3779b97f4a7c15u);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9u;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebu;
    return z ^ (z >> 31);
}
static double uniform(void) { return (next() >> 11) * 0x1p-53; }
static float normal(void) { return sqrt(-2 * log(1 - uniform())) * cos(6.283185307179586 * uniform()); }

// c = a b, for a of n rows and k columns and b of k rows and m columns.
static void product(float *c, const float *a, const float *b, long n, long k, long m) {
    memset(c, 0, n * m * sizeof *c);
    for (long i = 0; i < n; i++)
        for (long j = 0; j < k; j++) {
            float s = a[i * k + j];
            for (long l = 0; l < m; l++) c[i * m + l] += s * b[j * m + l];
            if (S.sum16) q(c + i * m, m, S.fmt);
        }
    q(c, n * m, S.fmt);
}
static void transpose(float *t, const float *a, long n, long m) {
    for (long i = 0; i < n; i++)
        for (long j = 0; j < m; j++) t[j * n + i] = a[i * m + j];
}

static unsigned char *text;
static long chars, split;
static int V;
static long rows[L], cols[L];  // layer 0 holds the embeddings
static float *w[L], *cast[L], *g[L], *m1[L], *m2[L], *bias[L], *gb[L], *b1[L], *b2[L];
static float *x[L], *z[L], *d[L], *t1, *t2;  // a layer's input, its product, and the gradient of that
static int in[HELD][C], out[HELD];

static double forward(int n) {
    for (int l = 0; l < L; l++) {
        memcpy(cast[l], w[l], rows[l] * cols[l] * sizeof(float));
        q(cast[l], rows[l] * cols[l], S.fmt);
    }
    for (int i = 0; i < n; i++)
        for (int c = 0; c < C; c++) memcpy(x[1] + i * C * E + c * E, cast[0] + in[i][c] * E, E * sizeof(float));
    for (int l = 1; l < L; l++) {
        product(z[l], x[l], cast[l], n, rows[l], cols[l]);
        for (int i = 0; i < n; i++)
            for (int j = 0; j < cols[l]; j++) z[l][i * cols[l] + j] += bias[l][j];
        q(z[l], n * cols[l], S.fmt);
        if (l == L - 1) break;
        for (long i = 0; i < n * cols[l]; i++) x[l + 1][i] = z[l][i] / (1 + expf(-z[l][i]));
        q(x[l + 1], n * cols[l], S.fmt);
    }
    double loss = 0;  // softmax and loss in 32 bits
    for (int i = 0; i < n; i++) {
        float *s = z[L - 1] + i * V, *p = d[L - 1] + i * V, top = s[0], sum = 0;
        for (int j = 1; j < V; j++) top = fmaxf(top, s[j]);
        for (int j = 0; j < V; j++) sum += p[j] = expf(s[j] - top);
        for (int j = 0; j < V; j++) p[j] /= sum;
        loss -= log(p[out[i]] + 1e-30);
        p[out[i]] -= 1;
    }
    return loss / n;
}

// Sizes of the FP32 run's gradients, by power of two: written to memory (0) and of the weights (1).
static long sizes[2][64];
static void tally(const float *a, long n, int which) {
    for (long i = 0; i < n; i++) {
        int e = a[i] == 0 ? -63 : ilogbf(a[i]);
        sizes[which][(e < -63 ? -63 : e) + 63]++;
    }
}

static void backward(float scale, int record) {
    for (long i = 0; i < (long)B * V; i++) d[L - 1][i] *= scale / B;
    q(d[L - 1], B * V, S.fmt);
    for (int l = L - 1; l >= 1; l--) {
        if (record) tally(d[l], B * cols[l], 0);
        transpose(t1, x[l], B, rows[l]);
        product(g[l], t1, d[l], rows[l], B, cols[l]);
        memset(gb[l], 0, cols[l] * sizeof(float));
        for (int i = 0; i < B; i++)
            for (int j = 0; j < cols[l]; j++) gb[l][j] += d[l][i * cols[l] + j];
        q(gb[l], cols[l], S.fmt);
        float *back = l > 1 ? d[l - 1] : t2;
        transpose(t1, cast[l], rows[l], cols[l]);
        product(back, d[l], t1, B, cols[l], rows[l]);
        if (l == 1) {
            memset(g[0], 0, (long)V * E * sizeof(float));
            for (int i = 0; i < B; i++)
                for (int c = 0; c < C; c++)
                    for (int e = 0; e < E; e++) g[0][in[i][c] * E + e] += back[i * C * E + c * E + e];
            q(g[0], V * E, S.fmt);
            break;
        }
        for (long i = 0; i < (long)B * cols[l - 1]; i++) {
            float v = z[l - 1][i], s = 1 / (1 + expf(-v));
            back[i] *= s * (1 + v * (1 - s));
        }
        q(back, (long)B * cols[l - 1], S.fmt);
    }
    if (record)
        for (int l = 1; l < L; l++) tally(g[l], rows[l] * cols[l], 1);
}

static long moved, tried;
static void adam(float *p, const float *grad, float *m, float *v, long n, float inv, int step, int keep) {
    float lr = 1e-3f * (step < 200 ? (step + 1) / 200.f : 0.5f * (1 + cosf(3.14159265f * step / STEPS)));
    float c1 = 1 - powf(0.9f, step + 1), c2 = 1 - powf(0.999f, step + 1);
    for (long i = 0; i < n; i++) {
        float a = grad[i] * inv;
        m[i] = 0.9f * m[i] + 0.1f * a;
        v[i] = 0.999f * v[i] + 0.001f * a * a;
        float u = lr * (m[i] / c1) / (sqrtf(v[i] / c2) + 1e-8f), now = p[i] - u;
        if (!keep) q(&now, 1, S.fmt);
        tried += u != 0;
        moved += now != p[i];
        p[i] = now;
    }
}

static float *room(long n) { return aligned_alloc(64, (n * sizeof(float) + 127) & ~63L); }
static void pick(int i, long at) {
    for (int c = 0; c < C; c++) in[i][c] = text[at + c];
    out[i] = text[at + C];
}

int main(int argc, char **argv) {
    FILE *f = argc > 3 ? fopen(argv[1], "rb") : NULL;
    if (!f) return fprintf(stderr, "lab TEXT SETTING SEED\n"), 1;
    for (unsigned i = 0; i < sizeof SETTINGS / sizeof *SETTINGS; i++)
        if (!strcmp(argv[2], SETTINGS[i].name)) S = SETTINGS[i];
    text = malloc(1 << 22);
    chars = fread(text, 1, 1 << 22, f);
    int code[256];
    memset(code, -1, sizeof code);
    for (long i = 0; i < chars; i++) {
        if (code[text[i]] < 0) code[text[i]] = V++;
        text[i] = code[text[i]];
    }
    split = chars * 9 / 10;
    state = atol(argv[3]);
    long size[L + 1] = {0, C * E, H, H, H, V};
    long most = 0, weights = 0;
    for (int l = 0; l < L; l++) {
        rows[l] = l ? size[l] : V, cols[l] = l ? size[l + 1] : E;
        long n = rows[l] * cols[l];
        weights += n + (l ? cols[l] : 0);
        w[l] = room(n), cast[l] = room(n), g[l] = room(n), m1[l] = calloc(n, 4), m2[l] = calloc(n, 4);
        bias[l] = calloc(cols[l], 4), gb[l] = room(cols[l]), b1[l] = calloc(cols[l], 4), b2[l] = calloc(cols[l], 4);
        x[l] = room(HELD * rows[l]), z[l] = room(HELD * cols[l]), d[l] = room(HELD * cols[l]);
        for (long i = 0; i < n; i++) w[l][i] = normal() * (l ? 1 / sqrtf(rows[l]) : 1);
        if (!S.master) q(w[l], n, S.fmt);
        if (n > most) most = n;
    }
    t1 = room(most + (long)B * C * E), t2 = room((long)B * C * E);

    float scale = S.scaling ? 65536 : 1;
    int good = 0, skipped = 0;
    double recent = 0;
    printf("%s, seed %s: %ld characters, %d kinds, %ld weights\n", S.name, argv[3], chars, V, weights);
    for (int step = 0; step < STEPS; step++) {
        for (int i = 0; i < B; i++) pick(i, next() % (split - C));
        recent += forward(B);
        backward(scale, S.fmt == FP32 && step == STEPS / 2);
        int bad = 0;
        for (int l = 0; l < L; l++) {
            for (long i = 0; i < rows[l] * cols[l]; i++) bad |= !isfinite(g[l][i]);
            for (long i = 0; l && i < cols[l]; i++) bad |= !isfinite(gb[l][i]);
        }
        if (S.scaling && bad) {  // PyTorch's rule: halve and skip, double after 2,000 good steps
            printf("step %d: overflow, loss scale %g -> %g\n", step, scale, scale / 2);
            scale /= 2, good = 0, skipped++;
        } else {
            if (step % 1000 == 0 || step == STEPS - 1) moved = tried = 0;
            for (int l = 0; l < L; l++) {
                adam(w[l], g[l], m1[l], m2[l], rows[l] * cols[l], 1 / scale, step, S.master);
                if (l) adam(bias[l], gb[l], b1[l], b2[l], cols[l], 1 / scale, step, 1);
            }
            if (step % 1000 == 0) printf("step %d: loss %.4f, %.1f%% of the updates change their weight\n", step, step ? recent / 1000 : recent, 100. * moved / tried), recent = 0;
            if (S.scaling && ++good == 2000) {
                printf("step %d: 2000 good steps, loss scale %g -> %g\n", step, scale, scale * 2);
                scale *= 2, good = 0;
            }
        }
    }
    for (int i = 0; i < HELD; i++) pick(i, split + i * (chars - split - C) / HELD);
    printf("held-out loss %.4f, loss scale %g, %d steps skipped\n", forward(HELD), scale, skipped);
    if (S.fmt == FP32)
        for (int k = 0; k < 2; k++) {
            printf("%s", k ? "sizes of weight gradients, by power of two from -63:" : "sizes of activation gradients, by power of two from -63:");
            for (int e = 0; e < 64; e++) printf(" %ld", sizes[k][e]);
            printf("\n");
        }
}

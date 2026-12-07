/* Encode and decode throughput of PPP byte stuffing, HDLC bit stuffing and
 * COBS, one frame at a time, over the frames in a record file written by
 * bench.py (records: 16-bit little-endian length, then the frame).
 *
 *   cc -O2 -march=native -o bench bench.c
 *   ./bench frames.bin RUNS SECONDS_PER_RUN
 *
 * Prints one JSON object per (scheme, direction, run): payload MB/s.
 * Every run first checks that decoding returns the original frames.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}

/* ---- PPP (RFC 1662 4.2) ------------------------------------------------ */
static uint8_t esc_tab[256];
static void ppp_set_accm(uint32_t accm) {
  memset(esc_tab, 0, sizeof esc_tab);
  esc_tab[0x7d] = esc_tab[0x7e] = 1;
  for (int c = 0; c < 32; c++) esc_tab[c] = (accm >> c) & 1;
  esc_tab[0x7d] = esc_tab[0x7e] = 1;
}
static size_t ppp_enc(const uint8_t *in, size_t n, uint8_t *out) {
  uint8_t *o = out;
  for (size_t i = 0; i < n; i++) {
    uint8_t b = in[i];
    if (esc_tab[b]) { *o++ = 0x7d; *o++ = b ^ 0x20; } else *o++ = b;
  }
  return o - out;
}
static size_t ppp_dec(const uint8_t *in, size_t n, uint8_t *out) {
  uint8_t *o = out;
  for (size_t i = 0; i < n; i++) {
    uint8_t b = in[i];
    if (b == 0x7d) b = in[++i] ^ 0x20;
    *o++ = b;
  }
  return o - out;
}

/* ---- HDLC bit stuffing (RFC 1662 5.2), LSB first ------------------------
 * Byte-at-a-time tables. Encode: state = trailing run of 1s (0-4); for each
 * input byte the table gives the 8-10 output bits, their count and the next
 * state. Decode: state = run of 1s (0-4), or 5 = the next bit is a stuffed 0.
 * Output bits collect in a 64-bit accumulator, LSB first. */
typedef struct { uint16_t bits; uint8_t len, next; } step_t;
static step_t enc_tab[5][256], dec_tab[6][256];
static void hdlc_tables(void) {
  for (int s0 = 0; s0 < 5; s0++)
    for (int b = 0; b < 256; b++) {
      int s = s0, len = 0; unsigned bits = 0;
      for (int i = 0; i < 8; i++) {
        int bit = (b >> i) & 1;
        bits |= bit << len++;
        if (bit) { if (++s == 5) { len++; s = 0; } } else s = 0;
      }
      enc_tab[s0][b] = (step_t){bits, len, s};
    }
  for (int s0 = 0; s0 < 6; s0++)
    for (int b = 0; b < 256; b++) {
      int s = s0, len = 0; unsigned bits = 0;
      for (int i = 0; i < 8; i++) {
        int bit = (b >> i) & 1;
        if (s == 5) { s = 0; continue; } /* stuffed 0 (a 1 here is a flag or abort) */
        bits |= bit << len++;
        s = bit ? s + 1 : 0;
      }
      dec_tab[s0][b] = (step_t){bits, len, s};
    }
}
/* Returns the number of output bits. */
static size_t hdlc_enc(const uint8_t *in, size_t n, uint8_t *out) {
  uint64_t acc = 0; int have = 0, s = 0; uint8_t *o = out;
  for (size_t i = 0; i < n; i++) {
    step_t t = enc_tab[s][in[i]];
    acc |= (uint64_t)t.bits << have; have += t.len; s = t.next;
    while (have >= 8) { *o++ = (uint8_t)acc; acc >>= 8; have -= 8; }
  }
  size_t nbits = (o - out) * 8 + have;
  if (have) *o = (uint8_t)acc;
  return nbits;
}
static size_t hdlc_dec(const uint8_t *in, size_t nbits, uint8_t *out) {
  uint64_t acc = 0; int have = 0, s = 0; uint8_t *o = out;
  size_t full = nbits / 8;
  for (size_t i = 0; i <= full; i++) {
    uint8_t b = in[i];
    step_t t;
    if (i == full) {           /* last partial byte: step bit by bit */
      int rem = nbits % 8; if (!rem) break;
      unsigned bits = 0; int len = 0;
      for (int k = 0; k < rem; k++) {
        int bit = (b >> k) & 1;
        if (s == 5) { s = 0; continue; }
        bits |= bit << len++; s = bit ? s + 1 : 0;
      }
      t = (step_t){bits, len, s};
    } else t = dec_tab[s][b];
    acc |= (uint64_t)t.bits << have; have += t.len; s = t.next;
    while (have >= 8) { *o++ = (uint8_t)acc; acc >>= 8; have -= 8; }
  }
  return o - out;
}

/* ---- COBS (Cheshire and Baker 1999) ------------------------------------- */
static size_t cobs_enc(const uint8_t *in, size_t n, uint8_t *out) {
  uint8_t *code_p = out, *o = out + 1, code = 1;
  for (size_t i = 0; i < n; i++) {
    if (in[i]) { *o++ = in[i]; if (++code != 0xff) continue; }
    *code_p = code; code_p = o++; code = 1;
  }
  *code_p = code;
  return o - out;
}
static size_t cobs_dec(const uint8_t *in, size_t n, uint8_t *out) {
  const uint8_t *end = in + n; uint8_t *o = out;
  while (in < end) {
    uint8_t code = *in++;
    for (int k = 1; k < code; k++) *o++ = *in++;
    if (code != 0xff && in < end) *o++ = 0;
  }
  return o - out;
}

static size_t copy_enc(const uint8_t *in, size_t n, uint8_t *out) { memcpy(out, in, n); return n; }

/* ---- driver ---------------------------------------------------------------- */
typedef size_t (*fn_t)(const uint8_t *, size_t, uint8_t *);
static uint8_t *frames; static size_t *off, *len, nframes, payload;
static uint8_t *encbuf, *decbuf; static size_t *encoff, *enclen;

static double run(fn_t f, int decode, double secs, volatile size_t *sink) {
  double t0 = now(), t; long reps = 0; size_t s = 0;
  do {
    for (size_t i = 0; i < nframes; i++)
      s += decode ? f(encbuf + encoff[i], enclen[i], decbuf) : f(frames + off[i], len[i], encbuf + encoff[i]);
    reps++;
  } while ((t = now() - t0) < secs);
  *sink += s;
  return reps * (double)payload / t / 1e6;
}

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "usage: %s frames.bin RUNS SECONDS\n", argv[0]); return 2; }
  FILE *fp = fopen(argv[1], "rb"); fseek(fp, 0, SEEK_END); long sz = ftell(fp); rewind(fp);
  uint8_t *raw = malloc(sz); if (fread(raw, 1, sz, fp) != (size_t)sz) return 1; fclose(fp);
  int runs = atoi(argv[2]); double secs = atof(argv[3]);
  off = malloc(sizeof(size_t) * sz); len = malloc(sizeof(size_t) * sz);
  for (long p = 0; p < sz; ) { size_t l = raw[p] | raw[p + 1] << 8; off[nframes] = p + 2; len[nframes++] = l; payload += l; p += 2 + l; }
  frames = raw;
  encoff = malloc(sizeof(size_t) * nframes); enclen = malloc(sizeof(size_t) * nframes);
  size_t cap = 0; for (size_t i = 0; i < nframes; i++) { encoff[i] = cap; cap += 2 * len[i] + 16; }
  encbuf = malloc(cap); decbuf = malloc(4096);
  hdlc_tables();
  struct { const char *name; fn_t enc, dec; uint32_t accm; int bits; } S[] = {
    {"copy", copy_enc, copy_enc, 0, 0},
    {"ppp0", ppp_enc, ppp_dec, 0, 0},
    {"pppdef", ppp_enc, ppp_dec, 0xffffffff, 0},
    {"hdlc", hdlc_enc, hdlc_dec, 0, 1},
    {"cobs", cobs_enc, cobs_dec, 0, 0},
  };
  volatile size_t sink = 0;
  for (int r = 0; r < runs; r++)
    for (size_t k = 0; k < sizeof S / sizeof *S; k++) {
      ppp_set_accm(S[k].accm);
      for (size_t i = 0; i < nframes; i++) enclen[i] = S[k].enc(frames + off[i], len[i], encbuf + encoff[i]);
      for (size_t i = 0; i < nframes; i++) {   /* round trip check */
        size_t m = S[k].dec(encbuf + encoff[i], enclen[i], decbuf);
        if (m != len[i] || memcmp(decbuf, frames + off[i], m)) { fprintf(stderr, "%s: frame %zu does not round-trip\n", S[k].name, i); return 1; }
      }
      double e = run(S[k].enc, 0, secs, &sink);
      double d = run(S[k].dec, 1, secs, &sink);
      printf("{\"scheme\":\"%s\",\"run\":%d,\"frames\":%zu,\"payload\":%zu,\"encode_MBps\":%.1f,\"decode_MBps\":%.1f}\n",
             S[k].name, r, nframes, payload, e, d);
      fflush(stdout);
    }
  return sink == 42;
}

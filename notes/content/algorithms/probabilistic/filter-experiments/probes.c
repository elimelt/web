// Slots read by a quotient filter's lookup, for present and absent keys. Needs no data: keys are 0, 1, 2, ... hashed.
// gcc -O2 -w -o probes probes.c -lm && ./probes > probes.txt
#include <stdio.h>
#include "filters.h"
int main(void) {
  const double load[] = {.75, .9};
  const long ask = 1000000;
  for (int trial = 0; trial < 3; trial++) for (int j = 0; j < 2; j++) {
    qfilter f; qf_init(&f, 22, 8, 1000 + trial);
    uint64_t n = load[j] * f.ns, first = (uint64_t)trial << 40;
    for (uint64_t i = 0; i < n; i++) qf_insert(&f, first + i);
    double present = 0, absent = 0;
    for (long i = 0; i < ask; i++) { present += qf_probe_len(&f, first + 3 * i % n); absent += qf_probe_len(&f, (1ull << 50) + i); }
    printf("load %.2f present %.2f absent %.2f\n", load[j], present / ask, absent / ask);
    qf_free(&f);
  }
}

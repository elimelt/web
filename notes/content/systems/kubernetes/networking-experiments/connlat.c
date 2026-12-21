/* connlat.c: new-connection setup latency, and which endpoint answered.
 *
 *   connlat lat  IP PORT COUNT   time COUNT sequential connect() calls (each a new 5-tuple, so each
 *                                one is a new conntrack entry whose first packet walks the NAT rules);
 *                                prints p10 p50 p90 mean in microseconds
 *   connlat dist IP PORT COUNT   COUNT connections; reads the endpoint address the server writes
 *                                back and prints a count per endpoint
 *   connlat hold IP PORT COUNT   one connection, COUNT request/response round trips over it
 *   connlat multi COUNT ROUNDS IP:PORT...
 *                                like lat for several targets, interleaved: ROUNDS rounds of
 *                                COUNT/ROUNDS connections to each target in turn, so that load
 *                                from other processes affects every target alike; one line per target
 *
 * Sockets close with SO_LINGER 0 (RST) so the client never piles up TIME_WAIT sockets.
 * Build: gcc -O2 -o connlat connlat.c
 */
#include <arpa/inet.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

static double now_us(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e6 + t.tv_nsec / 1e3;
}
static int cmp(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return x < y ? -1 : x > y;
}
static int dial(struct sockaddr_in *sa, double *us) {
  int s = socket(AF_INET, SOCK_STREAM, 0);
  struct linger l = {1, 0};
  setsockopt(s, SOL_SOCKET, SO_LINGER, &l, sizeof l);
  double t0 = now_us();
  if (connect(s, (struct sockaddr *)sa, sizeof *sa) < 0) { perror("connect"); exit(1); }
  if (us) *us = now_us() - t0;
  return s;
}
int main(int argc, char **argv) {
  if (argc < 5) { fprintf(stderr, "usage: connlat lat|dist|hold IP PORT COUNT | multi COUNT ROUNDS IP:PORT...\n"); return 2; }
  if (!strcmp(argv[1], "multi")) {
    int n = atoi(argv[2]), rounds = atoi(argv[3]), t = argc - 4, per = n / rounds;
    struct sockaddr_in *sas = calloc(t, sizeof *sas);
    double **v = calloc(t, sizeof *v);
    for (int j = 0; j < t; j++) {
      char host[64]; strncpy(host, argv[4 + j], sizeof host - 1); host[63] = 0;
      char *c = strchr(host, ':'); *c = 0;
      sas[j].sin_family = AF_INET; sas[j].sin_port = htons(atoi(c + 1));
      inet_pton(AF_INET, host, &sas[j].sin_addr);
      v[j] = malloc(per * rounds * sizeof(double));
      for (int i = 0; i < 50; i++) close(dial(&sas[j], NULL)); /* warm up */
    }
    for (int r = 0; r < rounds; r++)
      for (int j = 0; j < t; j++)
        for (int i = 0; i < per; i++) close(dial(&sas[j], &v[j][r * per + i]));
    for (int j = 0; j < t; j++) {
      int m = per * rounds; double sum = 0;
      for (int i = 0; i < m; i++) sum += v[j][i];
      qsort(v[j], m, sizeof(double), cmp);
      printf("%s p10 %.2f p50 %.2f p90 %.2f mean %.2f n %d\n", argv[4 + j], v[j][m / 10], v[j][m / 2], v[j][m * 9 / 10], sum / m, m);
    }
    return 0;
  }
  struct sockaddr_in sa = {.sin_family = AF_INET, .sin_port = htons(atoi(argv[3]))};
  inet_pton(AF_INET, argv[2], &sa.sin_addr);
  int n = atoi(argv[4]);
  if (!strcmp(argv[1], "lat")) {
    double *v = malloc(n * sizeof *v);
    for (int i = 0; i < 50; i++) close(dial(&sa, NULL)); /* warm up */
    for (int i = 0; i < n; i++) close(dial(&sa, &v[i]));
    double sum = 0;
    for (int i = 0; i < n; i++) sum += v[i];
    qsort(v, n, sizeof *v, cmp);
    printf("p10 %.2f p50 %.2f p90 %.2f mean %.2f n %d\n", v[n / 10], v[n / 2], v[n * 9 / 10], sum / n, n);
  } else if (!strcmp(argv[1], "dist")) {
    char names[16][32]; int counts[16] = {0}, k = 0;
    for (int i = 0; i < n; i++) {
      int s = dial(&sa, NULL); char buf[32] = {0};
      int r = read(s, buf, sizeof buf - 1); close(s);
      if (r <= 0) { fprintf(stderr, "short read\n"); return 1; }
      int j; for (j = 0; j < k && strcmp(names[j], buf); j++) ;
      if (j == k) { if (k == 16) return 1; strcpy(names[k++], buf); }
      counts[j]++;
    }
    for (int j = 0; j < k; j++) printf("%s %d\n", names[j], counts[j]);
  } else if (!strcmp(argv[1], "hold")) {
    int s = dial(&sa, NULL), one = 1; char buf[64];
    setsockopt(s, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
    if (read(s, buf, sizeof buf) <= 0) return 1; /* greeting */
    for (int i = 0; i < n; i++) {
      if (write(s, "x", 1) != 1 || read(s, buf, 1) != 1) { fprintf(stderr, "echo failed at %d\n", i); return 1; }
    }
    close(s); printf("round trips %d\n", n);
  }
  return 0;
}

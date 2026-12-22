// burst.c: one "request" = T threads that each burn W ms of CPU in parallel.
// Prints one JSON line per request: wall time from start to the last thread finishing.
// Usage: burst T W_ms REQUESTS GAP_ms SEED
#define _GNU_SOURCE
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
static int T, W;
static pthread_barrier_t start;
static double now(clockid_t c){struct timespec t;clock_gettime(c,&t);return t.tv_sec*1e3+t.tv_nsec/1e6;}
static void *worker(void *a){
  pthread_barrier_wait(&start);
  double t0=now(CLOCK_THREAD_CPUTIME_ID);
  volatile unsigned long x=0;
  while(now(CLOCK_THREAD_CPUTIME_ID)-t0 < W) for(int i=0;i<1000;i++) x+=i;
  double *end=a; *end=now(CLOCK_MONOTONIC); return 0;
}
int main(int argc,char**argv){
  T=atoi(argv[1]); W=atoi(argv[2]); int R=atoi(argv[3]); int gap=atoi(argv[4]); srand(atoi(argv[5]));
  pthread_t th[64]; double end[64];
  for(int r=0;r<R;r++){
    usleep((gap + rand()%200)*1000); // random phase relative to the CFS period
    pthread_barrier_init(&start,0,T+1);
    for(int i=0;i<T;i++) pthread_create(&th[i],0,worker,&end[i]);
    double t0=now(CLOCK_MONOTONIC);
    pthread_barrier_wait(&start);
    double last=t0;
    for(int i=0;i<T;i++){pthread_join(th[i],0); if(end[i]>last) last=end[i];}
    printf("{\"req\":%d,\"wall_ms\":%.3f}\n",r,last-t0); fflush(stdout);
    pthread_barrier_destroy(&start);
  }
}

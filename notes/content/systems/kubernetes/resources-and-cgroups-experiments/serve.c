// serve.c: an open-loop server. Requests arrive as a Poisson process at RATE per second;
// each needs SVC ms of CPU on one of NW worker threads (FIFO queue). Prints one line per
// request after warm-up: response time in ms (arrival to completion).
// Usage: serve NW SVC_ms RATE DURATION_s SEED
#define _GNU_SOURCE
#include <math.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
static double now(clockid_t c){struct timespec t;clock_gettime(c,&t);return t.tv_sec*1e3+t.tv_nsec/1e6;}
#define QN (1<<20)
static double q[QN]; static long qh, qt; static int stop;
static pthread_mutex_t mu = PTHREAD_MUTEX_INITIALIZER; static pthread_cond_t cv = PTHREAD_COND_INITIALIZER;
static double SVC, *resp; static long nresp;
static void *worker(void *a){
  for(;;){
    pthread_mutex_lock(&mu);
    while(qh==qt && !stop) pthread_cond_wait(&cv,&mu);
    if(qh==qt && stop){pthread_mutex_unlock(&mu);return 0;}
    double arr=q[qh++ % QN]; pthread_mutex_unlock(&mu);
    double t0=now(CLOCK_THREAD_CPUTIME_ID); volatile unsigned long x=0;
    while(now(CLOCK_THREAD_CPUTIME_ID)-t0 < SVC) for(int i=0;i<500;i++) x+=i;
    double r=now(CLOCK_MONOTONIC)-arr;
    pthread_mutex_lock(&mu); resp[nresp++]=r; pthread_mutex_unlock(&mu);
  }
}
int main(int argc,char**argv){
  int NW=atoi(argv[1]); SVC=atof(argv[2]); double rate=atof(argv[3]); double dur=atof(argv[4]); srand48(atol(argv[5]));
  resp=malloc(sizeof(double)*QN); pthread_t th[64];
  for(int i=0;i<NW;i++) pthread_create(&th[i],0,worker,0);
  double start=now(CLOCK_MONOTONIC), t=start; long n=0;
  while(t-start < dur*1e3){
    t += -log(1-drand48())/rate*1e3;
    double w; while((w=t-now(CLOCK_MONOTONIC))>0) usleep(w>2?(useconds_t)((w-1)*1e3):50);
    pthread_mutex_lock(&mu); q[qt++ % QN]=t; n++; pthread_cond_signal(&cv); pthread_mutex_unlock(&mu);
  }
  pthread_mutex_lock(&mu); stop=1; pthread_cond_broadcast(&cv); pthread_mutex_unlock(&mu);
  for(int i=0;i<NW;i++) pthread_join(th[i],0);
  long skip=nresp/10; // drop the first 10% as warm-up (completion order)
  for(long i=skip;i<nresp;i++) printf("%.3f\n",resp[i]);
  fprintf(stderr,"arrivals %ld completed %ld\n",n,nresp);
}

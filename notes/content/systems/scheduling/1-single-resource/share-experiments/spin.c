// CPU-bound spinner for measuring CPU shares under CFS/EEVDF.
// Usage: spin START_NS DURATION_MS OUTFILE
// Sleeps until CLOCK_MONOTONIC reaches START_NS, then spins until
// START_NS + DURATION_MS, reading CLOCK_MONOTONIC in a loop. Every gap
// longer than 20 us between consecutive reads (the process was not running)
// is recorded; the delay between START_NS and the first read after the sleep
// (wake-up latency) counts as the first gap. Writes: pid, nice, cpu_ns
// (CLOCK_PROCESS_CPUTIME_ID over the window), number of gaps, then one
// "gap_start_ns gap_end_ns" line per gap, relative to START_NS.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
#include <sys/resource.h>
#define MAXG 200000
#define THRESH 20000LL
static long long now(clockid_t c){struct timespec t;clock_gettime(c,&t);return t.tv_sec*1000000000LL+t.tv_nsec;}
static long long gs[MAXG], ge[MAXG];
int main(int argc,char**argv){
  if(argc<4){fprintf(stderr,"usage: spin START_NS DURATION_MS OUTFILE\n");return 2;}
  long long start=atoll(argv[1]), end=start+atoll(argv[2])*1000000LL;
  struct timespec ts={start/1000000000LL,start%1000000000LL};
  clock_nanosleep(CLOCK_MONOTONIC,TIMER_ABSTIME,&ts,NULL);
  long long c0=now(CLOCK_PROCESS_CPUTIME_ID), prev=start; int n=0;
  while(prev<end){long long t=now(CLOCK_MONOTONIC); if(t-prev>THRESH&&n<MAXG){gs[n]=prev-start;ge[n]=t-start;n++;} prev=t;}
  long long c1=now(CLOCK_PROCESS_CPUTIME_ID);
  FILE*f=fopen(argv[3],"w"); if(!f){perror("open");return 1;}
  fprintf(f,"%d %d %lld %d\n",getpid(),getpriority(PRIO_PROCESS,0),c1-c0,n);
  for(int i=0;i<n;i++)fprintf(f,"%lld %lld\n",gs[i],ge[i]);
  fclose(f); return 0;}

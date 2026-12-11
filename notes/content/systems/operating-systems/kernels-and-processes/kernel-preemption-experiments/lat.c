// Wakeup-latency probe (cyclictest-like). A SCHED_FIFO thread pinned to one CPU
// sleeps until an absolute CLOCK_MONOTONIC deadline and records how late it
// resumed. The period is drawn uniformly from [pmin, pmax] microseconds so that
// wakeups fall at uniformly distributed points of whatever else runs on the CPU.
// usage: lat CPU PRIO SECONDS OUT.bin [PMIN_US PMAX_US]
// OUT.bin: little-endian uint32 lateness in nanoseconds (saturating), one per wakeup.
#define _GNU_SOURCE
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <time.h>
static int64_t now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1000000000LL+t.tv_nsec;}
static uint64_t s=88172645463325252ULL;
static uint64_t xr(void){s^=s<<13;s^=s>>7;s^=s<<17;return s;}
int main(int argc,char**argv){
  if(argc<5){fprintf(stderr,"usage\n");return 2;}
  int cpu=atoi(argv[1]),prio=atoi(argv[2]);double secs=atof(argv[3]);
  int64_t pmin=(argc>5?atoll(argv[5]):800)*1000, pmax=(argc>6?atoll(argv[6]):1200)*1000;
  cpu_set_t set;CPU_ZERO(&set);CPU_SET(cpu,&set);
  if(sched_setaffinity(0,sizeof set,&set)){perror("affinity");return 1;}
  struct sched_param p={.sched_priority=prio};
  if(prio>0&&sched_setscheduler(0,SCHED_FIFO,&p)){perror("fifo");return 1;}
  if(mlockall(MCL_CURRENT|MCL_FUTURE)){perror("mlockall");}
  s^=(uint64_t)now();
  size_t cap=(size_t)(secs*1e9/pmin)+16,n=0; uint32_t*buf=malloc(cap*4);
  for(size_t i=0;i<cap;i++)buf[i]=0; /* prefault */
  int64_t end=now()+(int64_t)(secs*1e9), t=now();
  while(n<cap){
    t+=pmin+(int64_t)(xr()%(uint64_t)(pmax-pmin+1));
    struct timespec ts={t/1000000000LL,t%1000000000LL};
    clock_nanosleep(CLOCK_MONOTONIC,TIMER_ABSTIME,&ts,NULL);
    int64_t d=now()-t; if(d<0)d=0; if(d>0xffffffffLL)d=0xffffffffLL;
    buf[n++]=(uint32_t)d;
    if(t>end)break;
  }
  FILE*f=fopen(argv[4],"wb");fwrite(buf,4,n,f);fclose(f);
  return 0;
}

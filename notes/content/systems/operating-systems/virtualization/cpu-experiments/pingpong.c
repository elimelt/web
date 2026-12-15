// Round trip between two threads on two vCPUs: blocking (futex wake -> IPI to a possibly
// halted vCPU) versus spinning (cache-line handoff only). usage: pingpong MODE CPU_A CPU_B ITERS
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
#include <sched.h>
#include <time.h>
#include <unistd.h>
#include <linux/futex.h>
#include <sys/syscall.h>
#include <stdatomic.h>
static _Atomic int flag; static int mode, iters;
static void pin(int c){cpu_set_t s;CPU_ZERO(&s);CPU_SET(c,&s);pthread_setaffinity_np(pthread_self(),sizeof s,&s);}
static void waitfor(int v){ if(mode) { while(atomic_load(&flag)!=v) __builtin_ia32_pause(); }
  else { int x; while((x=atomic_load(&flag))!=v) syscall(SYS_futex,&flag,FUTEX_WAIT_PRIVATE,x,0,0,0);} }
static void setto(int v){ atomic_store(&flag,v); if(!mode) syscall(SYS_futex,&flag,FUTEX_WAKE_PRIVATE,1,0,0,0); }
static int cb;
static void*peer(void*a){pin(cb); for(int i=0;i<iters;i++){waitfor(2*i+1); setto(2*i+2);} return 0;}
int main(int c,char**v){ mode=!strcmp(v[1],"spin"); int ca=atoi(v[2]); cb=atoi(v[3]); iters=atoi(v[4]);
  pthread_t t; pin(ca); pthread_create(&t,0,peer,0); usleep(1000);
  struct timespec a,b; clock_gettime(CLOCK_MONOTONIC,&a);
  for(int i=0;i<iters;i++){ setto(2*i+1); waitfor(2*i+2);} 
  clock_gettime(CLOCK_MONOTONIC,&b); pthread_join(t,0);
  printf("{\"mode\":\"%s\",\"a\":%d,\"b\":%d,\"rt_ns\":%.1f}\n",v[1],ca,cb,((b.tv_sec-a.tv_sec)*1e9+(b.tv_nsec-a.tv_nsec))/iters);
}

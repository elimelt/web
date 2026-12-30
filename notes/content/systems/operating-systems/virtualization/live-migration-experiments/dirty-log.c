// dirty.c, but it also prints its clock and its count of writes about every 100 ms,
// so that a stall shows. Built static and put in the initramfs as /bin/dirty.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <stdint.h>
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
int main(int argc,char**argv){
  size_t mb=atol(argv[1]); double rate=atof(argv[2]); const char*pat=argc>3?argv[3]:"rand";
  size_t np=mb*256; volatile unsigned char*b=malloc(np*4096); memset((void*)b,1,np*4096);
  printf("dirty: %zu pages ready\n",np); fflush(stdout);
  uint64_t x=88172645463325252ull; size_t i=0; double t0=now(); uint64_t n=0; double lp=0;
  for(;;){
    double target=(now()-t0)*rate;
    while(n<target){
      size_t p;
      if(pat[0]=='s'){p=i++%np;}
      else{ x^=x<<13;x^=x>>7;x^=x<<17;
        if(pat[0]=='h') p=(x%10<9)? (x>>8)%(np/10) : (x>>8)%np; else p=(x>>8)%np; }
      b[p*4096+(n&4095)]++; n++;
      // While stalled, look at the clock every 16 writes.
      if((n&15)==0&&now()-lp>.1){lp=now();printf("W %.3f %lu\n",lp-t0,n);fflush(stdout);}
    }
    if(now()-lp>.1){lp=now();printf("W %.3f %lu\n",lp-t0,n);fflush(stdout);}
    struct timespec ts={0,200000}; nanosleep(&ts,0);
  }
}

// First-touch cost per 4 KiB page of fresh anonymous memory in a KVM guest whose
// balloon device has free page reporting on. usage: touch MB WAIT_S REPS
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1e9+t.tv_nsec;}
static double touch(size_t mb){
  size_t n=mb<<20; char*p=mmap(0,n,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS,-1,0);
  madvise(p,n,MADV_NOHUGEPAGE);
  double t=now(); for(size_t i=0;i<n;i+=4096) p[i]=1; double dt=now()-t;
  munmap(p,n); return dt/(n/4096);
}
int main(int c,char**v){ size_t mb=atol(v[1]); int wait=atoi(v[2]); int reps=atoi(v[3]);
  for(int r=0;r<reps;r++){
    double a=touch(mb);          // after a long idle: freed memory has been reported
    double b=touch(mb);          // immediately again: same guest frames, not yet reported
    printf("{\"rep\":%d,\"after_wait_ns\":%.1f,\"immediate_ns\":%.1f,\"wait_s\":%d}\n",r,a,b,wait); fflush(stdout);
    sleep(wait);
  }
}

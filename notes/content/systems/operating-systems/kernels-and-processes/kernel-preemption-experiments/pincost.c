// Splits the cost of process_vm_readv() of 4 MiB into copying and pinning:
// times, per 4 MiB chunk of a 64 MiB populated region, (a) memcpy in user
// space and (b) process_vm_readv of the same chunk, interleaved, N rounds.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/uio.h>
#include <time.h>
#include <unistd.h>
static long long now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1000000000LL+t.tv_nsec;}
static int cmp(const void*a,const void*b){double x=*(double*)a,y=*(double*)b;return (x>y)-(x<y);}
int main(int argc,char**argv){
  int rounds=argc>1?atoi(argv[1]):200; size_t tot=64<<20, ch=4<<20, k=tot/ch;
  char*src=mmap(0,tot,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS|MAP_POPULATE,-1,0); memset(src,1,tot);
  char*dst=malloc(tot); memset(dst,0,tot);
  double*a=malloc(sizeof(double)*rounds*k),*b=malloc(sizeof(double)*rounds*k); size_t n=0;
  for(int r=0;r<rounds;r++) for(size_t i=0;i<k;i++){
    long long t0=now(); memcpy(dst+i*ch,src+i*ch,ch); long long t1=now();
    struct iovec l={dst+i*ch,ch}, rm={src+i*ch,ch}; process_vm_readv(getpid(),&l,1,&rm,1,0); long long t2=now();
    a[n]=(t1-t0)/1e3; b[n]=(t2-t1)/1e3; n++;
  }
  qsort(a,n,sizeof(double),cmp); qsort(b,n,sizeof(double),cmp);
  printf("chunks %zu\nmemcpy_us p25 %.1f p50 %.1f p75 %.1f\npvreadv_us p25 %.1f p50 %.1f p75 %.1f\n",n,a[n/4],a[n/2],a[3*n/4],b[n/4],b[n/2],b[3*n/4]);
  return 0;
}

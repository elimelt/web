// readbench FILE PATTERN CACHE NREADS
//   PATTERN: seq | rand (4 KiB-aligned offsets from a fixed-seed LCG)
//   CACHE: cold  (posix_fadvise DONTNEED first, then buffered reads)
//          warm  (buffered reads; the caller has read the file once before)
//          direct (O_DIRECT, bypasses the page cache)
// prints: nreads, elapsed_s, MiB_per_s, mean_us
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
int main(int argc,char**argv){
  const char*path=argv[1];int rnd=!strcmp(argv[2],"rand");const char*c=argv[3];long n=atol(argv[4]);
  int direct=!strcmp(c,"direct");
  int fd=open(path,O_RDONLY|(direct?O_DIRECT:0));if(fd<0){perror("open");return 1;}
  struct stat st;fstat(fd,&st);long nblk=st.st_size/4096;
  if(!strcmp(c,"cold")){fdatasync(fd);posix_fadvise(fd,0,0,POSIX_FADV_DONTNEED);}
  void*buf;posix_memalign(&buf,4096,4096);uint64_t x=88172645463325252ULL;
  double t0=now();
  for(long i=0;i<n;i++){long b;
    if(rnd){x^=x<<13;x^=x>>7;x^=x<<17;b=(long)(x%nblk);}else b=i%nblk;
    if(pread(fd,buf,4096,(off_t)b*4096)!=4096){perror("pread");return 1;}}
  double el=now()-t0;
  printf("%ld %.3f %.1f %.2f\n",n,el,n*4096.0/el/1048576,el/n*1e6);return 0;}

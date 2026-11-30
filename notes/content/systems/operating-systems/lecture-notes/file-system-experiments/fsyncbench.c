// fsyncbench: write 4 KiB blocks one at a time and sync after each.
// usage: fsyncbench FILE MODE SYNC N
//   MODE: append (new file, extend by 4 KiB each op) | overwrite (rewrite
//         blocks of an existing, fully written file, cycling over 64 MiB)
//   SYNC: fsync | fdatasync | none
// prints: ops, elapsed_s, ops_per_s, sync_median_us, sync_p99_us
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static int cmp(const void*a,const void*b){double x=*(double*)a,y=*(double*)b;return x<y?-1:x>y;}
int main(int argc,char**argv){
  if(argc<5){fprintf(stderr,"usage\n");return 2;}
  const char*path=argv[1];int append=!strcmp(argv[2],"append");
  int dosync=strcmp(argv[3],"none")!=0;int fdat=!strcmp(argv[3],"fdatasync");
  long n=atol(argv[4]);long region=64L*1024*1024/4096;
  int fd=open(path,append?(O_RDWR|O_CREAT|O_TRUNC):O_RDWR,0644);
  if(fd<0){perror("open");return 1;}
  char buf[4096];memset(buf,'x',sizeof buf);
  double*lat=malloc(sizeof(double)*n);double t0=now();
  for(long i=0;i<n;i++){
    buf[0]=(char)i;
    off_t off=append? (off_t)i*4096 : (off_t)(i%region)*4096;
    if(pwrite(fd,buf,4096,off)!=4096){perror("pwrite");return 1;}
    double s=now();
    if(dosync){ if((fdat?fdatasync(fd):fsync(fd))){perror("sync");return 1;} }
    lat[i]=(now()-s)*1e6;
  }
  double el=now()-t0;qsort(lat,n,sizeof(double),cmp);
  printf("%ld %.3f %.1f %.1f %.1f\n",n,el,n/el,lat[n/2],lat[(long)(n*0.99)]);
  close(fd);return 0;}

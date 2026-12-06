// meta: create N files in an empty directory (each open O_CREAT, write SIZE
// bytes, close), then stat each, then unlink each. Prints per-op microseconds
// for the three phases.
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
int main(int argc,char**argv){
  const char*dir=argv[1];long n=atol(argv[2]);long size=atol(argv[3]);
  char buf[65536];memset(buf,'y',sizeof buf);char p[4096];struct stat st;
  if(mkdir(dir,0755)){perror("mkdir");return 1;}
  double t0=now();
  for(long i=0;i<n;i++){snprintf(p,sizeof p,"%s/f%07ld",dir,i);
    int fd=open(p,O_WRONLY|O_CREAT|O_EXCL,0644);if(fd<0){perror("open");return 1;}
    if(size&&write(fd,buf,size)!=size){perror("write");return 1;}close(fd);}
  double t1=now();
  for(long i=0;i<n;i++){snprintf(p,sizeof p,"%s/f%07ld",dir,i);if(stat(p,&st)){perror("stat");return 1;}}
  double t2=now();
  for(long i=0;i<n;i++){snprintf(p,sizeof p,"%s/f%07ld",dir,i);if(unlink(p)){perror("unlink");return 1;}}
  double t3=now();rmdir(dir);
  printf("%.2f %.2f %.2f\n",(t1-t0)/n*1e6,(t2-t1)/n*1e6,(t3-t2)/n*1e6);return 0;}

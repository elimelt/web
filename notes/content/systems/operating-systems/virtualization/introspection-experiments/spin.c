// spin NAME MB: names itself, touches MB of memory, then works in short bursts for ever, printing a beat each second
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <sys/prctl.h>
#include <unistd.h>
int main(int c,char**v){ prctl(PR_SET_NAME,v[1]); size_t n=atol(v[2])<<20; char*b=malloc(n); memset(b,1,n);
 int quiet=c>3; time_t t0=time(0),last=0; volatile unsigned long x=0;
 for(;;){ for(int i=0;i<200000;i++) x+=b[(i*4096ul)%n]; struct timespec ts={0,2000000}; nanosleep(&ts,0);
  time_t t=time(0); if(t!=last&&!quiet){last=t; printf("%s pid %d beat %ld\n",v[1],getpid(),(long)(t-t0)); fflush(stdout);} } }

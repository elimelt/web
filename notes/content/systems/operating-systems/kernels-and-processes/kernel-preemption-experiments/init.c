// pid 1 of a one-CPU guest: a hog repeats one long system call, a probe sleeps and wakes beside it.
// Kernel command line after "--": CLASS(rt|fair) CALL(pvread|spin|zero) N STEP_NS
#define _GNU_SOURCE
#include <fcntl.h>
#include <sched.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/syscall.h>
#include <sys/timerfd.h>
#include <sys/uio.h>
#include <sys/wait.h>
#include <signal.h>
#include <time.h>
#include <unistd.h>
#define T "/sys/kernel/tracing/"
static void put(const char*f,const char*s){int d=open(f,O_WRONLY|O_TRUNC);if(d<0||write(d,s,strlen(s))<0)printf("cannot write %s\n",f);close(d);}
static long now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1000000000L+t.tv_nsec;}
static int mk; static void mark(const char*s){(void)!write(mk,s,strlen(s));}
static void cat(const char*f){char b[65536];int d=open(f,O_RDONLY);long n;while((n=read(d,b,sizeof b))>0)(void)!write(1,b,n);close(d);}
int main(int c,char**v){
  setvbuf(stdout,0,_IONBF,0);
  mount("proc","/proc","proc",0,0);mount("sysfs","/sys","sysfs",0,0);mount("tracefs","/sys/kernel/tracing","tracefs",0,0);mount("debugfs","/sys/kernel/debug","debugfs",0,0);
  const char*cls=c>1?v[1]:"rt",*call=c>2?v[2]:"pvread";int n=c>3?atoi(v[3]):20;
  cat("/sys/kernel/debug/sched/preempt");
  if(getenv("feat"))put("/sys/kernel/debug/sched/features",getenv("feat")); // feat=NO_HRTICK on the command line
  put(T "trace_clock","mono");put(T "buffer_size_kb","8192");
  put(T "events/sched/sched_switch/trigger","stacktrace");
  put(T "events/sched/sched_switch/enable","1");put(T "events/timer/tick_stop/enable","0");put(T "events/irq_vectors/local_timer_entry/enable","1");put(T "events/sched/sched_waking/enable","1");
  mk=open(T "trace_marker",O_WRONLY);  size_t S=32<<20;char*src=mmap(0,S,3,MAP_PRIVATE|MAP_ANONYMOUS|MAP_POPULATE,-1,0),*dst=mmap(0,S,3,MAP_PRIVATE|MAP_ANONYMOUS|MAP_POPULATE,-1,0);
  memset(src,1,S);memset(dst,2,S);
  // One timer per call, set to fire OFF ns after the call begins, at a fixed distance from the scheduler tick.
  int tf=timerfd_create(CLOCK_MONOTONIC,0);long step=c>4?atol(v[4]):250000,phase=c>5?atol(v[5]):500000;
  put(T "tracing_on","1");
  pid_t h=fork();
  if(!h){ // the probe
    struct sched_param p={.sched_priority=50};
    if(!strcmp(cls,"rt")){if(sched_setscheduler(0,SCHED_FIFO,&p))perror("fifo");}
    else{struct{unsigned size,policy;unsigned long flags;int nice;unsigned prio;unsigned long rt,dl,per;}a={48,0,0,0,0,100000,0,0};if(syscall(SYS_sched_setattr,0,&a,0))perror("setattr");}
    unsigned long x;for(;;){if(read(tf,&x,8)==8)mark("probe runs");}
  }
  memset(dst,3,S); // fork() left these pages shared; take the write faults now, not in the calls
  struct timespec w={0,40000000};nanosleep(&w,0);
  for(int i=0;i<n;i++){
    // The first three calls only warm up: they still take page faults.
    long off=i<3?-1:(i-3)*step;char b[64];sprintf(b,"offset %ld",off);if(off<0)off=100000;
    long t;while((t=now())%4000000>5000);          // a tick boundary of the clock
    long e=t-t%4000000+4000000+phase;mark(b);while(now()<e);
    struct itimerspec it={{0,0},{0,0}};long at=e+20000+off;it.it_value.tv_sec=at/1000000000;it.it_value.tv_nsec=at%1000000000;
    timerfd_settime(tf,TFD_TIMER_ABSTIME,&it,0);while(now()<e+20000-2000);
    mark("enter");
    if(!strcmp(call,"pvread")){struct iovec l={dst,S},r={src,S};process_vm_readv(getpid(),&l,1,&r,1,0);}
    else if(!strcmp(call,"spin")){for(long q=now();now()<q+5000000;);}
    else if(!strcmp(call,"zero")){int z=open("/dev/zero",O_RDONLY);(void)!read(z,dst,S);close(z);}
    mark("leave");
    while(now()<at+12000000);
  }
  put(T "tracing_on","0");kill(h,9);printf("TRACE\n");cat(T "trace");printf("\nEND\n");
  reboot(RB_AUTOBOOT);for(;;);
}

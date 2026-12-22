// rb MODE SECONDS: getpid() rate with one event per call, consumer thread on another CPU
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <sched.h>
#include <pthread.h>
#include <time.h>
#include <sys/syscall.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
#include <linux/perf_event.h>
#include "rb.skel.h"
static volatile int stop; static unsigned long got, lost;
static int on_rb(void*c,void*d,size_t s){got++;return 0;}
static void on_pb(void*c,int cpu,void*d,__u32 s){got++;}
static enum bpf_perf_event_ret on_raw(void*c,int cpu,struct perf_event_header*h){if(h->type==PERF_RECORD_SAMPLE)got++;else if(h->type==PERF_RECORD_LOST)lost+=((__u64*)(h+1))[1];return LIBBPF_PERF_EVENT_CONT;}
static void on_lost(void*c,int cpu,__u64 n){lost+=n;}
static struct rb_bpf *sk; static int mode;
static void pin(int c){cpu_set_t s;CPU_ZERO(&s);CPU_SET(c,&s);sched_setaffinity(0,sizeof s,&s);}
static void *consumer(void*a){pin(3);
  if(mode==4){struct ring_buffer*r=ring_buffer__new(bpf_map__fd(sk->maps.rb),on_rb,0,0);while(!stop)ring_buffer__consume(r);ring_buffer__consume(r);ring_buffer__free(r);}
  else if(mode==5){struct perf_event_attr at={0};at.config=PERF_COUNT_SW_BPF_OUTPUT;at.type=PERF_TYPE_SOFTWARE;at.sample_type=PERF_SAMPLE_RAW;at.sample_period=1;at.wakeup_events=64;
    LIBBPF_OPTS(perf_buffer_raw_opts,ro); struct perf_buffer*p=perf_buffer__new_raw(bpf_map__fd(sk->maps.pb),256,&at,on_raw,0,&ro);while(!stop)perf_buffer__poll(p,10);perf_buffer__consume(p);perf_buffer__free(p);}
  else if(mode==1||mode==2){struct ring_buffer*r=ring_buffer__new(bpf_map__fd(sk->maps.rb),on_rb,0,0);while(!stop)ring_buffer__poll(r,10);ring_buffer__consume(r);ring_buffer__free(r);}
  else if(mode==3){struct perf_buffer*p=perf_buffer__new(bpf_map__fd(sk->maps.pb),256,on_pb,on_lost,0,0);while(!stop)perf_buffer__poll(p,10);perf_buffer__consume(p);perf_buffer__free(p);}
  return 0;}
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static int quiet(enum libbpf_print_level l,const char*f,va_list a){return 0;}
int main(int argc,char**argv){
  mode=atoi(argv[1]); double secs=atof(argv[2]); int attach=mode>=0;
  libbpf_set_print(quiet);
  if(attach){ sk=rb_bpf__open(); sk->rodata->mode=mode; sk->rodata->tgid=getpid(); if(rb_bpf__load(sk)||rb_bpf__attach(sk)){fprintf(stderr,"fail\n");return 1;} }
  pthread_t th; if(attach) pthread_create(&th,0,consumer,0);
  pin(1); usleep(100000);
  unsigned long n=0; double t0=now(),t1;
  do{ for(int i=0;i<10000;i++) syscall(SYS_getpid); n+=10000; t1=now(); }while(t1-t0<secs);
  stop=1; if(attach) pthread_join(th,0);
  unsigned long drops=attach?sk->bss->drops:0;
  printf("{\"mode\":%d,\"evbytes\":%d,\"calls\":%lu,\"ns_per_call\":%.2f,\"delivered\":%lu,\"drops\":%lu,\"lost\":%lu}\n",mode,EVWORDS*8,n,(t1-t0)*1e9/n,got,drops,lost);
  return 0;}

// hookbench MODE SECONDS : ns per getpid() (or per call of target()) with one program attached
//  modes: none, none_other (getppid), tp_other and rawtp_other (program on getpid, loop calls getppid), tp, rawtp, tpbtf, ucall (target() with nothing attached), uprobe, uretprobe
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sched.h>
#include <time.h>
#include <sys/syscall.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
__attribute__((noinline)) int target(int x) { asm volatile("" ::: "memory"); return x + 1; }
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static int quiet(enum libbpf_print_level l,const char*f,va_list a){return 0;}
int main(int argc,char**argv){
  const char *mode=argv[1]; double secs=atof(argv[2]);
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(1,&s); sched_setaffinity(0,sizeof s,&s);
  libbpf_set_print(quiet);
  struct bpf_object *o=bpf_object__open_file("hooks.bpf.o",0); struct bpf_program *p; const char *want=NULL;
  int other=!!strstr(mode,"_other"); if(!strncmp(mode,"tp_other",8)||!strcmp(mode,"tp")) want="tp_getpid"; else if(!strncmp(mode,"rawtp",5)) want="rawtp_sys_enter"; else if(!strcmp(mode,"tpbtf")) want="tpbtf_sys_enter";
  else if(!strcmp(mode,"uprobe")) want="up_target"; else if(!strcmp(mode,"uretprobe")) want="uret_target";
  bpf_object__for_each_program(p,o) bpf_program__set_autoload(p, want && !strcmp(bpf_program__name(p),want));
  if(bpf_object__load(o)){fprintf(stderr,"load failed\n");return 1;}
  struct bpf_link *l=NULL;
  if(want){ p=bpf_object__find_program_by_name(o,want);
    if(!strncmp(mode,"up",2)||!strncmp(mode,"uret",4)){ LIBBPF_OPTS(bpf_uprobe_opts,uo,.func_name="target",.retprobe=!strcmp(mode,"uretprobe")); l=bpf_program__attach_uprobe_opts(p,getpid(),"/proc/self/exe",0,&uo);}
    else l=bpf_program__attach(p);
    if(!l){fprintf(stderr,"attach failed\n");return 1;} }
  int user = !strcmp(mode,"ucall")||!strcmp(mode,"uprobe")||!strcmp(mode,"uretprobe");
  volatile int acc=0; unsigned long n=0; double t0=now(),t1;
  do{ if(user) for(int i=0;i<1000;i++) acc=target(acc); else if(other) for(int i=0;i<1000;i++) syscall(SYS_getppid); else for(int i=0;i<1000;i++) syscall(SYS_getpid); n+=1000; t1=now(); }while(t1-t0<secs);
  struct bpf_map *bss=bpf_object__find_map_by_name(o,".bss"); __u64 hits=0; int z=0; if(bss) bpf_map_lookup_elem(bpf_map__fd(bss),&z,&hits);
  struct bpf_prog_info pi; memset(&pi,0,sizeof pi); __u32 pl=sizeof pi; if(want) bpf_obj_get_info_by_fd(bpf_program__fd(p),&pi,&pl);
  printf("{\"mode\":\"%s\",\"calls\":%lu,\"ns_per_call\":%.2f,\"hits\":%llu,\"run_cnt\":%llu,\"run_time_ns\":%llu}\n",mode,n,(t1-t0)*1e9/n,(unsigned long long)hits,(unsigned long long)pi.run_cnt,(unsigned long long)pi.run_time_ns);
  return 0; }

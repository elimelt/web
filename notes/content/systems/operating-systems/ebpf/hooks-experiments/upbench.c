// upbench FUNC SECONDS [probe] : ns per call of FUNC, a user-space function whose first
// instruction is endbr64 (t_endbr), a 1-byte nop (t_nop1) or a 5-byte nop (t_nop5),
// with nothing attached or with a uprobe on its first instruction (third argument "probe").
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sched.h>
#include <time.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
int t_endbr(int), t_nop1(int), t_nop5(int);
asm(".text\n.globl t_endbr\n.type t_endbr,@function\nt_endbr: endbr64\n lea 1(%rdi),%eax\n ret\n.size t_endbr,.-t_endbr\n"
    ".globl t_nop1\n.type t_nop1,@function\nt_nop1: nop\n lea 1(%rdi),%eax\n ret\n.size t_nop1,.-t_nop1\n"
    ".globl t_nop5\n.type t_nop5,@function\nt_nop5: .byte 0x0f,0x1f,0x44,0x00,0x00\n lea 1(%rdi),%eax\n ret\n.size t_nop5,.-t_nop5\n");
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static int quiet(enum libbpf_print_level l,const char*f,va_list a){return 0;}
int main(int argc,char**argv){
  const char *fn=argv[1]; double secs=atof(argv[2]); int probe=argc>3;
  int (*f)(int)=!strcmp(fn,"t_nop1")?t_nop1:!strcmp(fn,"t_nop5")?t_nop5:t_endbr;
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(1,&s); sched_setaffinity(0,sizeof s,&s);
  libbpf_set_print(quiet);
  struct bpf_object *o=bpf_object__open_file("hooks.bpf.o",0); struct bpf_program *p;
  bpf_object__for_each_program(p,o) bpf_program__set_autoload(p, !strcmp(bpf_program__name(p),"up_target"));
  if(bpf_object__load(o)){fprintf(stderr,"load failed\n");return 1;}
  if(probe){ p=bpf_object__find_program_by_name(o,"up_target"); LIBBPF_OPTS(bpf_uprobe_opts,uo,.func_name=fn);
    if(!bpf_program__attach_uprobe_opts(p,getpid(),"/proc/self/exe",0,&uo)){fprintf(stderr,"attach failed\n");return 1;} }
  volatile int acc=0; unsigned long n=0; double t0=now(),t1;
  do{ for(int i=0;i<1000;i++) acc=f(acc); n+=1000; t1=now(); }while(t1-t0<secs);
  struct bpf_map *bss=bpf_object__find_map_by_name(o,".bss"); unsigned long long hits=0; int z=0; if(bss) bpf_map_lookup_elem(bpf_map__fd(bss),&z,&hits);
  printf("{\"func\":\"%s\",\"probe\":%d,\"calls\":%lu,\"ns_per_call\":%.2f,\"hits\":%llu}\n",fn,probe,n,(t1-t0)*1e9/n,hits);
  return 0; }

// testrun OBJ PROG REPEAT : load, report sizes, and run BPF_PROG_TEST_RUN with a 64-byte packet
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
static int quiet(enum libbpf_print_level l,const char*f,va_list a){return 0;}
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
int main(int argc,char**argv){ libbpf_set_print(quiet);
  struct bpf_object*o=bpf_object__open_file(argv[1],0); struct bpf_program*p;
  bpf_object__for_each_program(p,o) bpf_program__set_autoload(p,!strcmp(bpf_program__name(p),argv[2]));
  double t0=now(); if(bpf_object__load(o)){fprintf(stderr,"load failed\n");return 1;} double t1=now();
  int fd=bpf_program__fd(bpf_object__find_program_by_name(o,argv[2]));
  struct bpf_prog_info i; memset(&i,0,sizeof i); __u32 l=sizeof i; bpf_obj_get_info_by_fd(fd,&i,&l);
  char pkt[64]={0}; pkt[12]=8; LIBBPF_OPTS(bpf_test_run_opts,r,.data_in=pkt,.data_size_in=64,.repeat=atoi(argv[3]));
  bpf_prog_test_run_opts(fd,&r);
  printf("{\"prog\":\"%s\",\"insns\":%u,\"jited_bytes\":%u,\"load_s\":%.6f,\"ns_per_run\":%u,\"retval\":%u}\n",argv[2],i.xlated_prog_len/8,i.jited_prog_len,t1-t0,r.duration,r.retval);
  return 0; }

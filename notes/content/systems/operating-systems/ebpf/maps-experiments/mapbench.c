// mapbench NKEYS REPS: per-op ns for each program, JSON lines
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
#define ITERS 10000
static int quiet(enum libbpf_print_level l,const char*f,va_list a){return 0;}
static int fd_of(struct bpf_object*o,const char*n){return bpf_map__fd(bpf_object__find_map_by_name(o,n));}
int main(int argc,char**argv){
  __u32 nkeys=atoi(argv[1]); int reps=atoi(argv[2]);
  libbpf_set_print(quiet);
  struct bpf_object *o=bpf_object__open_file("mapbench.bpf.o",0); size_t sz;
  *(__u32*)bpf_map__initial_value(bpf_object__find_map_by_name(o,".rodata"),&sz)=nkeys;
  if(bpf_object__load(o)){fprintf(stderr,"load failed\n");return 1;}
  int ncpu=libbpf_num_possible_cpus(); __u64 *pv=calloc(ncpu,8);
  for(__u32 k=0;k<nkeys;k++){ __u64 v=k;
    bpf_map_update_elem(fd_of(o,"arr"),&k,&v,0);
    bpf_map_update_elem(fd_of(o,"parr"),&k,pv,0);
    bpf_map_update_elem(fd_of(o,"hash"),&k,&v,0);
    bpf_map_update_elem(fd_of(o,"hash_np"),&k,&v,0);
    bpf_map_update_elem(fd_of(o,"phash"),&k,pv,0);
    bpf_map_update_elem(fd_of(o,"lru"),&k,&v,0);
    struct { __u32 p,a; } lk={32,k}; bpf_map_update_elem(fd_of(o,"lpm"),&lk,&v,0);
    bpf_map_update_elem(fd_of(o,"bloom"),NULL,&k,0);
  }
  char pkt[64]={0};
  struct bpf_program *p;
  bpf_object__for_each_program(p,o){
    for(int r=0;r<reps;r++){
      LIBBPF_OPTS(bpf_test_run_opts,t,.data_in=pkt,.data_size_in=sizeof pkt,.repeat=50);
      int e=bpf_prog_test_run_opts(bpf_program__fd(p),&t);
      printf("{\"prog\":\"%s\",\"nkeys\":%u,\"rep\":%d,\"err\":%d,\"ns_per_run\":%u,\"ns_per_iter\":%.3f}\n",bpf_program__name(p),nkeys,r,e,t.duration,t.duration/(double)ITERS);
    }
  }
  return 0;
}

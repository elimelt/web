// mapbench NKEYS REPS: per-op ns for each program, JSON lines
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
#include "mapbench.skel.h"
#define ITERS 10000
static int quiet(enum libbpf_print_level l,const char*f,va_list a){return 0;}
int main(int argc,char**argv){
  __u32 nkeys=atoi(argv[1]); int reps=atoi(argv[2]);
  libbpf_set_print(quiet);
  struct mapbench_bpf *s=mapbench_bpf__open(); s->rodata->nkeys=nkeys;
  if(mapbench_bpf__load(s)){fprintf(stderr,"load failed\n");return 1;}
  int ncpu=libbpf_num_possible_cpus(); __u64 *pv=calloc(ncpu,8);
  for(__u32 k=0;k<nkeys;k++){ __u64 v=k;
    bpf_map_update_elem(bpf_map__fd(s->maps.arr),&k,&v,0);
    bpf_map_update_elem(bpf_map__fd(s->maps.parr),&k,pv,0);
    bpf_map_update_elem(bpf_map__fd(s->maps.hash),&k,&v,0);
    bpf_map_update_elem(bpf_map__fd(s->maps.hash_np),&k,&v,0);
    bpf_map_update_elem(bpf_map__fd(s->maps.phash),&k,pv,0);
    bpf_map_update_elem(bpf_map__fd(s->maps.lru),&k,&v,0);
    struct { __u32 p,a; } lk={32,k}; bpf_map_update_elem(bpf_map__fd(s->maps.lpm),&lk,&v,0);
    bpf_map_update_elem(bpf_map__fd(s->maps.bloom),NULL,&k,0);
  }
  char pkt[64]={0};
  struct bpf_program *p;
  bpf_object__for_each_program(p,s->obj){
    for(int r=0;r<reps;r++){
      LIBBPF_OPTS(bpf_test_run_opts,o,.data_in=pkt,.data_size_in=sizeof pkt,.repeat=50);
      int e=bpf_prog_test_run_opts(bpf_program__fd(p),&o);
      printf("{\"prog\":\"%s\",\"nkeys\":%u,\"rep\":%d,\"err\":%d,\"ns_per_run\":%u,\"ns_per_iter\":%.3f}\n",bpf_program__name(p),nkeys,r,e,o.duration,o.duration/(double)ITERS);
    }
  }
  return 0;
}

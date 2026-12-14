// jitdump OBJ PROG : load one program and print its xlated instructions, JIT image and line info as JSON
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
#include <bpf/btf.h>
static int quiet(enum libbpf_print_level l,const char*f,va_list a){return 0;}
int main(int argc,char**argv){
  libbpf_set_print(quiet);
  struct bpf_object*o=bpf_object__open_file(argv[1],0); struct bpf_program*p;
  bpf_object__for_each_program(p,o) bpf_program__set_autoload(p,!strcmp(bpf_program__name(p),argv[2]));
  if(bpf_object__load(o)){fprintf(stderr,"load failed\n");return 1;}
  int fd=bpf_program__fd(bpf_object__find_program_by_name(o,argv[2])); if(argc>3) bpf_obj_pin(fd,argv[3]);
  struct bpf_prog_info i; memset(&i,0,sizeof i); __u32 len=sizeof i; bpf_obj_get_info_by_fd(fd,&i,&len);
  __u32 xl=i.xlated_prog_len, jl=i.jited_prog_len, nl=i.nr_line_info, njl=i.nr_jited_line_info, nk=i.nr_jited_ksyms, nfl=i.nr_jited_func_lens;
  void *x=malloc(xl), *j=malloc(jl); struct bpf_line_info *li=calloc(nl,sizeof *li); __u64 *jli=calloc(njl,8), *ks=calloc(nk,8); __u32 *fl=calloc(nfl,4);
  memset(&i,0,sizeof i); i.xlated_prog_len=xl; i.xlated_prog_insns=(__u64)(long)x; i.jited_prog_len=jl; i.jited_prog_insns=(__u64)(long)j;
  i.nr_line_info=nl; i.line_info_rec_size=sizeof *li; i.line_info=(__u64)(long)li; i.nr_jited_line_info=njl; i.jited_line_info_rec_size=8; i.jited_line_info=(__u64)(long)jli;
  i.nr_jited_ksyms=nk; i.jited_ksyms=(__u64)(long)ks; i.nr_jited_func_lens=nfl; i.jited_func_lens=(__u64)(long)fl;
  len=sizeof i; if(bpf_obj_get_info_by_fd(fd,&i,&len)){perror("info");return 1;}
  printf("{\"name\":\"%s\",\"xlated\":\"",argv[2]); for(__u32 k=0;k<xl;k++) printf("%02x",((unsigned char*)x)[k]);
  printf("\",\"jited\":\""); for(__u32 k=0;k<jl;k++) printf("%02x",((unsigned char*)j)[k]);
  printf("\",\"ksyms\":["); for(__u32 k=0;k<nk;k++) printf("%s%llu",k?",":"",(unsigned long long)ks[k]);
  printf("],\"func_lens\":["); for(__u32 k=0;k<nfl;k++) printf("%s%u",k?",":"",fl[k]);
  printf("],\"line_info\":["); for(__u32 k=0;k<nl;k++) printf("%s[%u,%u,%u]",k?",":"",li[k].insn_off,li[k].line_col>>10,li[k].line_col&0x3ff);
  printf("],\"jited_line_info\":["); for(__u32 k=0;k<njl;k++) printf("%s%llu",k?",":"",(unsigned long long)jli[k]);
  printf("]}\n"); return 0; }

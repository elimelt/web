// loadinfo: load every program in a BPF object with libbpf, print one JSON line per program
// with the verifier's statistics, load time, and sizes. Usage: loadinfo obj.o [log_level]
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <errno.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
static char *logbuf;
static const size_t LOGSZ = 64u << 20;
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static void jsonstr(const char *s){putchar('"');for(;*s;s++){if(*s=='"'||*s=='\\')printf("\\%c",*s);else if(*s=='\n')printf("\\n");else if((unsigned char)*s<32)printf(" ");else putchar(*s);}putchar('"');}
static int quiet(enum libbpf_print_level l,const char*f,va_list a){return 0;}
int main(int argc,char**argv){
  int lvl = argc>2?atoi(argv[2]):4;
  const char *dumpdir = argc>3?argv[3]:NULL;
  libbpf_set_print(quiet);
  struct bpf_object *obj = bpf_object__open_file(argv[1], NULL);
  if(!obj){fprintf(stderr,"open failed\n");return 1;}
  struct bpf_program *p;
  logbuf = calloc(1,LOGSZ);
  // load programs one at a time: disable autoload on all but one
  int n=0; bpf_object__for_each_program(p,obj) n++;
  bpf_object__close(obj);
  for(int k=0;k<n;k++){
    obj = bpf_object__open_file(argv[1], NULL);
    int i=0; struct bpf_program *target=NULL;
    bpf_object__for_each_program(p,obj){ if(i==k) target=p; else bpf_program__set_autoload(p,false); i++; }
    logbuf[0]=0;
    bpf_program__set_log_level(target,lvl);
    bpf_program__set_log_buf(target,logbuf,LOGSZ);
    double t0=now(); int err=bpf_object__load(obj); double t1=now();
    printf("{\"prog\":"); jsonstr(bpf_program__name(target));
    printf(",\"err\":%d,\"load_s\":%.6f",err,t1-t0);
    // stats line(s) from log tail
    char *s = strstr(logbuf,"processed ");
    char *last=NULL; while(s){last=s; s=strstr(s+1,"processed ");}
    if(last){char line[512]; int j=0; while(last[j]&&last[j]!='\n'&&j<511){line[j]=last[j];j++;} line[j]=0; printf(",\"stats\":"); jsonstr(line);}
    char *vt=strstr(logbuf,"verification time"); if(vt){char line[256];int j=0;while(vt[j]&&vt[j]!='\n'&&j<255){line[j]=vt[j];j++;}line[j]=0;printf(",\"vtime\":");jsonstr(line);}
    if(err){ size_t L=strlen(logbuf); const char *tail = L>600?logbuf+L-600:logbuf; printf(",\"logtail\":"); jsonstr(tail);}
    if(dumpdir){char fn[512];snprintf(fn,sizeof fn,"%s/%s.log",dumpdir,bpf_program__name(target));FILE*f=fopen(fn,"w");if(f){fputs(logbuf,f);fclose(f);}}
    if(!err){
      struct bpf_prog_info info; memset(&info,0,sizeof info); __u32 len=sizeof info;
      bpf_obj_get_info_by_fd(bpf_program__fd(target),&info,&len);
      printf(",\"id\":%u,\"xlated_len\":%u,\"jited_len\":%u,\"verified_insns\":%u,\"insn_cnt\":%zu",info.id,info.xlated_prog_len,info.jited_prog_len,info.verified_insns,bpf_program__insn_cnt(target));
    }
    printf("}\n"); fflush(stdout);
    bpf_object__close(obj);
  }
  return 0;
}

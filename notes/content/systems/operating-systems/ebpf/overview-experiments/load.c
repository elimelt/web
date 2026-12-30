// Loads eBPF programs from a record file and prints verdict and log. As PID 1 in an initrd it reads /progs.bin.
// record: char name[48]; u32 type, level, mapsize, flags, want_jit, n; then n*8 bytes. mapsize>0: one array map, value_size=mapsize, its fd patched into ld_imm64 with src=1|2
#include <linux/bpf.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <sys/syscall.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <time.h>
static int b(int c, union bpf_attr *a){ return syscall(__NR_bpf,c,a,sizeof *a); }
static char lg[1<<26];
int main(int argc,char**argv){
  int pid1=getpid()==1; const char*f=argc>1?argv[1]:"/progs.bin";
  if(pid1){ mount("proc","/proc","proc",0,0); mount("sys","/sys","sysfs",0,0); }
  FILE*fp=fopen(f,"rb"); struct{char name[48];unsigned type,level,ms,flags,jit,n;}h;
  while(fp&&fread(&h,sizeof h,1,fp)==1){
    struct bpf_insn*in=malloc(h.n*8+8); fread(in,8,h.n,fp); int mfd=-1;
    if(h.ms){union bpf_attr a;memset(&a,0,sizeof a);a.map_type=BPF_MAP_TYPE_ARRAY;a.key_size=4;a.value_size=h.ms;a.max_entries=1;mfd=b(BPF_MAP_CREATE,&a);
      for(unsigned i=0;i<h.n;i++) if(in[i].code==0x18&&(in[i].src_reg==1||in[i].src_reg==2)) in[i].imm=mfd;}
    union bpf_attr a; memset(&a,0,sizeof a); a.prog_type=h.type;a.insn_cnt=h.n;a.insns=(unsigned long)in;a.license=(unsigned long)"GPL";a.log_level=h.level;a.log_size=sizeof lg;a.log_buf=(unsigned long)lg;a.prog_flags=h.flags;lg[0]=0;
    struct timespec t0,t1;clock_gettime(CLOCK_MONOTONIC,&t0);int fd=b(BPF_PROG_LOAD,&a);int e=errno;clock_gettime(CLOCK_MONOTONIC,&t1);
    printf("@@ %s %s %d %.3fms\n",h.name,fd>=0?"ACCEPT":"REJECT",fd>=0?0:e,(t1.tv_sec-t0.tv_sec)*1e3+(t1.tv_nsec-t0.tv_nsec)/1e6);
    fputs(lg,stdout);
    if(fd>=0&&h.jit){struct bpf_prog_info i;static unsigned char img[1<<20];memset(&i,0,sizeof i);i.jited_prog_len=sizeof img;i.jited_prog_insns=(unsigned long)img;union bpf_attr q;memset(&q,0,sizeof q);q.info.bpf_fd=fd;q.info.info_len=sizeof i;q.info.info=(unsigned long)&i;b(BPF_OBJ_GET_INFO_BY_FD,&q);printf("JIT ");for(unsigned k=0;k<i.jited_prog_len;k++)printf("%02x",img[k]);puts("");}
    if(fd>=0)close(fd); if(mfd>=0)close(mfd); free(in);
  }
  printf("@@END\n");fflush(stdout); if(pid1){sync();reboot(RB_POWER_OFF);} return 0;}

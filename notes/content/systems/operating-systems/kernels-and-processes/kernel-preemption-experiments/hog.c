// CPU hog pinned to one CPU (SCHED_OTHER). Repeats one operation until SIGTERM,
// then writes the durations (ns, uint32) of the operations it completed.
// usage: hog CPU MODE SIZE OUT.bin
// MODE: spin      user-mode loop of SIZE iterations (no system calls)
//       getpid    SIZE getpid() calls
//       zero      read(/dev/zero) of SIZE bytes into a buffer
//       urandom   getrandom() of SIZE bytes
//       memfdw    pwrite() of SIZE bytes into a memfd (tmpfs), truncated each time
//       munmap    mmap+populate SIZE bytes, then munmap
//       fork      fork() with SIZE bytes of populated private anonymous memory; child exits at once
//       mprotect  toggle PROT_READ/PROT_READ|WRITE on SIZE bytes of populated memory
//       select    select() on SIZE descriptors (all readable)
//       maps      read /proc/self/maps with SIZE separate mappings
//       sendfile  sendfile() SIZE bytes from a tmpfs file to /dev/null
//       cfr       copy_file_range() SIZE bytes between two memfds
//       pvread    process_vm_readv() of 64 MiB of the hog's own memory, as remote iovecs of SIZE bytes each
//       pagemap   read /proc/self/pagemap entries for SIZE bytes of populated memory
//       smaps     read /proc/self/smaps_rollup with SIZE bytes of populated memory
//       falloc    fallocate SIZE bytes in a memfd, then truncate it
//       mlock     mlock()+munlock() SIZE bytes of populated memory
//       thp       fault in SIZE bytes of THP-backed memory (MADV_HUGEPAGE), then MADV_DONTNEED
#define _GNU_SOURCE
#include <fcntl.h>
#include <sched.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/random.h>
#include <sys/sendfile.h>
#include <sys/uio.h>
#include <sys/select.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>
#include <time.h>
static int64_t now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1000000000LL+t.tv_nsec;}
static volatile sig_atomic_t stop=0; static void on(int s){(void)s;stop=1;}
int main(int argc,char**argv){
  if(argc<5){fprintf(stderr,"usage\n");return 2;}
  int cpu=atoi(argv[1]); const char*m=argv[2]; size_t sz=strtoull(argv[3],0,0);
  cpu_set_t set;CPU_ZERO(&set);CPU_SET(cpu,&set);sched_setaffinity(0,sizeof set,&set);
  signal(SIGTERM,on);
  size_t cap=1<<22,n=0; uint32_t*d=malloc(cap*4); memset(d,0,cap*4);
  char*buf=NULL; int fd=-1; char*region=NULL;
  if(!strcmp(m,"zero")||!strcmp(m,"urandom")||!strcmp(m,"memfdw")){buf=malloc(sz);memset(buf,1,sz);}
  if(!strcmp(m,"zero"))fd=open("/dev/zero",O_RDONLY);
  if(!strcmp(m,"memfdw"))fd=memfd_create("hog",0);
  if(!strcmp(m,"fork")||!strcmp(m,"mprotect")){region=mmap(0,sz,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS|MAP_POPULATE,-1,0);memset(region,1,sz);}
  fd_set rs; int maxfd=0; int pfd[2];
  if(!strcmp(m,"select")){ /* sz descriptors, all dup'd from a readable pipe */
    pipe(pfd); write(pfd[1],"x",1); FD_ZERO(&rs);
    for(size_t i=0;i<sz && i<FD_SETSIZE-8;i++){int f=dup(pfd[0]); if(f<0)break; if(f>maxfd)maxfd=f;}
  }
  if(!strcmp(m,"maps")){ long pg=sysconf(_SC_PAGESIZE);
    for(size_t i=0;i<sz;i++) mmap(0,pg,(i&1)?PROT_READ:PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS,-1,0);
    buf=malloc(1<<20);}
  int fd2=-1;
  if(!strcmp(m,"sendfile")){fd=memfd_create("src",0);char*b=malloc(1<<20);memset(b,2,1<<20);for(size_t o=0;o<sz;o+=1<<20)pwrite(fd,b,1<<20,o);fd2=open("/dev/null",O_WRONLY);}
  if(!strcmp(m,"cfr")){fd=memfd_create("src",0);char*b=malloc(1<<20);memset(b,2,1<<20);for(size_t o=0;o<sz;o+=1<<20)pwrite(fd,b,1<<20,o);fd2=memfd_create("dst",0);}
  if(!strcmp(m,"pvread")){size_t tot=64<<20;region=mmap(0,tot,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS|MAP_POPULATE,-1,0);memset(region,1,tot);buf=malloc(tot);memset(buf,0,tot);}
  if(!strcmp(m,"pagemap")||!strcmp(m,"smaps")||!strcmp(m,"mlock")){region=mmap(0,sz,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS|MAP_POPULATE,-1,0);memset(region,1,sz);buf=malloc(sz>(1<<20)?sz:(1<<20));}
  if(!strcmp(m,"pagemap"))fd=open("/proc/self/pagemap",O_RDONLY);
  if(!strcmp(m,"falloc"))fd=memfd_create("fa",0);
  if(!strcmp(m,"thp")){region=mmap(0,sz,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS,-1,0);madvise(region,sz,MADV_HUGEPAGE);}
  int prot=0; volatile uint64_t acc=0;
  while(!stop){
    int64_t t0=now();
    if(!strcmp(m,"spin")){for(size_t i=0;i<sz;i++)acc+=i*i;}
    else if(!strcmp(m,"getpid")){for(size_t i=0;i<sz;i++)syscall(SYS_getpid);}
    else if(!strcmp(m,"zero")){ssize_t r=read(fd,buf,sz);(void)r;}
    else if(!strcmp(m,"urandom")){size_t got=0;while(got<sz){ssize_t r=getrandom(buf+got,sz-got,0);if(r<=0)break;got+=r;}}
    else if(!strcmp(m,"memfdw")){ftruncate(fd,0);ssize_t r=pwrite(fd,buf,sz,0);(void)r;}
    else if(!strcmp(m,"munmap")){char*r=mmap(0,sz,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS|MAP_POPULATE,-1,0);munmap(r,sz);}
    else if(!strcmp(m,"fork")){pid_t p=fork(); if(p==0)_exit(0); waitpid(p,0,0);}
    else if(!strcmp(m,"mprotect")){mprotect(region,sz,prot?PROT_READ:PROT_READ|PROT_WRITE);prot^=1;}
    else if(!strcmp(m,"select")){fd_set r2; FD_ZERO(&r2); for(int f=pfd[0];f<=maxfd;f++)FD_SET(f,&r2); struct timeval tv={0,0}; select(maxfd+1,&r2,0,0,&tv);}
    else if(!strcmp(m,"maps")){int f=open("/proc/self/maps",O_RDONLY); while(read(f,buf,1<<20)>0); close(f);}
    else if(!strcmp(m,"sendfile")){off_t o=0;size_t left=sz;while(left){ssize_t r=sendfile(fd2,fd,&o,left);if(r<=0)break;left-=r;}}
    else if(!strcmp(m,"cfr")){ftruncate(fd2,0);loff_t a=0,b=0;size_t left=sz;while(left){ssize_t r=copy_file_range(fd,&a,fd2,&b,left,0);if(r<=0)break;left-=r;}}
    else if(!strcmp(m,"pvread")){static struct iovec r[1024];size_t tot=64<<20,k=tot/sz;if(k>1024)k=1024;for(size_t i=0;i<k;i++){r[i].iov_base=region+i*sz;r[i].iov_len=sz;}struct iovec l={buf,k*sz};process_vm_readv(getpid(),&l,1,r,k,0);}
    else if(!strcmp(m,"pagemap")){size_t np=sz/4096;ssize_t r=pread(fd,buf,np*8,((uintptr_t)region/4096)*8);(void)r;}
    else if(!strcmp(m,"smaps")){int f=open("/proc/self/smaps_rollup",O_RDONLY);while(read(f,buf,1<<16)>0);close(f);}
    else if(!strcmp(m,"falloc")){fallocate(fd,0,0,sz);ftruncate(fd,0);}
    else if(!strcmp(m,"mlock")){mlock(region,sz);munlock(region,sz);}
    else if(!strcmp(m,"thp")){for(size_t o=0;o<sz;o+=4096)region[o]=1;madvise(region,sz,MADV_DONTNEED);}
    else {fprintf(stderr,"bad mode\n");return 2;}
    int64_t dt=now()-t0; if(n<cap)d[n++]=dt>0xffffffffLL?0xffffffffu:(uint32_t)dt;
  }
  FILE*f=fopen(argv[4],"wb");fwrite(d,4,n,f);fclose(f);
  return 0;
}

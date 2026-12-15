// Per-operation cost of instructions that do and do not leave a KVM guest.
// usage: exitbench RUNS   (no root needed; SIGILL and SIGTRAP handlers skip ud2 and int3)
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <time.h>
#include <unistd.h>
#include <signal.h>
#include <ucontext.h>
#include <sys/syscall.h>
#include <cpuid.h>
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1e9+t.tv_nsec;}
static inline uint64_t rdtsc(void){uint32_t a,d;__asm__ volatile("rdtsc":"=a"(a),"=d"(d));return ((uint64_t)d<<32)|a;}
static inline uint64_t rdtscp(void){uint32_t a,d,c;__asm__ volatile("rdtscp":"=a"(a),"=d"(d),"=c"(c));return ((uint64_t)d<<32)|a;}
static inline void cpuid_leaf(unsigned l){unsigned a,b,c,d;__cpuid_count(l,0,a,b,c,d);__asm__ volatile(""::"r"(a),"r"(b),"r"(c),"r"(d));}
__attribute__((noinline)) static void empty(void){__asm__ volatile("");}
enum {N_EMPTY, N_RDTSC, N_RDTSCP, N_GETPID, N_CPUID0, N_CPUID1, N_CPUIDB, N_CPUIDKVM, N_VMCALL, N_UD2, N_VMCALL_SIG, N_INT3, NOPS};
static const char*names[]={"call","rdtsc","rdtscp","getpid","cpuid_0","cpuid_1","cpuid_b","cpuid_40000000","vmcall","ud2_sigill","vmcall_plus_ud2","int3_sigtrap"};
static const long iters[]={10000000,10000000,10000000,1000000,20000,20000,20000,20000,20000,20000,20000,20000};
static void onill(int sig, siginfo_t*si, void*uc){ ((ucontext_t*)uc)->uc_mcontext.gregs[REG_RIP]+=2; }
static void ontrap(int sig, siginfo_t*si, void*uc){}
static double run(int op,long n){
  volatile uint64_t s=0; double t=now();
  switch(op){
  case N_EMPTY: for(long i=0;i<n;i++) empty(); break;
  case N_RDTSC: for(long i=0;i<n;i++) s+=rdtsc(); break;
  case N_RDTSCP: for(long i=0;i<n;i++) s+=rdtscp(); break;
  case N_GETPID: for(long i=0;i<n;i++) s+=syscall(SYS_getpid); break;
  case N_CPUID0: for(long i=0;i<n;i++) cpuid_leaf(0); break;
  case N_CPUID1: for(long i=0;i<n;i++) cpuid_leaf(1); break;
  case N_CPUIDB: for(long i=0;i<n;i++) cpuid_leaf(0xb); break;
  case N_CPUIDKVM: for(long i=0;i<n;i++) cpuid_leaf(0x40000000); break;
  case N_VMCALL: for(long i=0;i<n;i++){long a=0;__asm__ volatile("vmcall":"+a"(a)::"memory");s+=a;} break;
  case N_UD2: for(long i=0;i<n;i++){__asm__ volatile("ud2":::"memory");} break;
  case N_INT3: for(long i=0;i<n;i++){__asm__ volatile("int3":::"memory");} break;
  case N_VMCALL_SIG: for(long i=0;i<n;i++){long a=0;__asm__ volatile("vmcall\n\tud2":"+a"(a)::"memory");s+=a;} break;
  }
  return (now()-t)/n;
}
int main(int argc,char**argv){
  int runs=argc>1?atoi(argv[1]):15;
  struct sigaction sa={0}; sa.sa_sigaction=onill; sa.sa_flags=SA_SIGINFO; sigaction(SIGILL,&sa,0); struct sigaction sb={0}; sb.sa_sigaction=ontrap; sb.sa_flags=SA_SIGINFO; sigaction(SIGTRAP,&sb,0);
  for(int op=0;op<NOPS;op++) run(op,iters[op]/10); // warm
  for(int r=0;r<runs;r++) for(int op=0;op<NOPS;op++)
    printf("{\"run\":%d,\"op\":\"%s\",\"ns\":%.3f}\n",r,names[op],run(op,iters[op]));
  return 0;
}

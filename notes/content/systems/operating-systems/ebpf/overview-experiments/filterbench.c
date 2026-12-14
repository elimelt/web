// filterbench MODE SECONDS
//  MODE 0: AF_PACKET socket on lo with no filter; user space parses every frame
//  MODE 1: classic BPF from tcpdump -dd 'udp dst port 53' (SO_ATTACH_FILTER)
//  MODE 2: eBPF socket filter sockfilt.bpf.o (SO_ATTACH_BPF)
//  MODE -1: no capture socket at all
// A sender thread on CPU 1 sends 64-byte UDP datagrams to 127.0.0.1, 1 in 100 to port 53
// and the rest to port 7000; the capture thread runs on CPU 3.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sched.h>
#include <pthread.h>
#include <time.h>
#include <arpa/inet.h>
#include <sys/socket.h>
#include <sys/resource.h>
#include <linux/if_packet.h>
#include <linux/if_ether.h>
#include <linux/filter.h>
#include <net/if.h>
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
static struct sock_filter udp53[] = {
#include "udp53.cbpf"
};
static volatile int stop; static unsigned long sent, captured, matched;
static int mode; static double cap_cpu;
static void pin(int c){cpu_set_t s;CPU_ZERO(&s);CPU_SET(c,&s);sched_setaffinity(0,sizeof s,&s);}
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static double thread_cpu(void){struct timespec t;clock_gettime(CLOCK_THREAD_CPUTIME_ID,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static int is_udp53(const unsigned char *f, int n){
  if(n<14+20+4) return 0; if(f[12]!=0x08||f[13]!=0x00) return 0; if(f[23]!=17) return 0;
  if(((f[20]<<8)|f[21])&0x1fff) return 0; int ihl=(f[14]&0xf)*4; if(n<14+ihl+4) return 0;
  return ((f[14+ihl+2]<<8)|f[14+ihl+3])==53; }
static void *sender(void*a){ pin(1);
  int s=socket(AF_INET,SOCK_DGRAM,0); struct sockaddr_in d1={.sin_family=AF_INET,.sin_port=htons(53),.sin_addr.s_addr=htonl(0x7f000001)}, d2=d1; d2.sin_port=htons(7000);
  char buf[64]={0}; struct mmsghdr m[100]; struct iovec iv[100];
  for(int i=0;i<100;i++){iv[i].iov_base=buf;iv[i].iov_len=sizeof buf;memset(&m[i],0,sizeof m[i]);m[i].msg_hdr.msg_iov=&iv[i];m[i].msg_hdr.msg_iovlen=1;m[i].msg_hdr.msg_name=i==0?&d1:&d2;m[i].msg_hdr.msg_namelen=sizeof d1;}
  while(!stop){ int r=sendmmsg(s,m,100,0); if(r>0) sent+=r; }
  return 0; }
static void *capture(void*a){ pin(3);
  int s=socket(AF_PACKET,SOCK_RAW,htons(ETH_P_ALL)); struct sockaddr_ll ll={.sll_family=AF_PACKET,.sll_protocol=htons(ETH_P_ALL),.sll_ifindex=if_nametoindex("lo")};
  int rcv=4<<20; setsockopt(s,SOL_SOCKET,SO_RCVBUF,&rcv,sizeof rcv);
  if(mode==1){struct sock_fprog p={.len=sizeof udp53/sizeof udp53[0],.filter=udp53}; if(setsockopt(s,SOL_SOCKET,SO_ATTACH_FILTER,&p,sizeof p)) perror("cbpf");}
  if(mode==2){struct bpf_object*o=bpf_object__open_file("sockfilt.bpf.o",0); if(bpf_object__load(o)) perror("load"); int fd=bpf_program__fd(bpf_object__find_program_by_name(o,"udp53")); if(setsockopt(s,SOL_SOCKET,SO_ATTACH_BPF,&fd,sizeof fd)) perror("ebpf");}
  bind(s,(void*)&ll,sizeof ll);
  struct timeval tv={0,100000}; setsockopt(s,SOL_SOCKET,SO_RCVTIMEO,&tv,sizeof tv);
  unsigned char f[2048]; double c0=thread_cpu();
  while(!stop){ int n=recv(s,f,sizeof f,0); if(n>0){captured++; if(is_udp53(f,n)) matched++;} }
  cap_cpu=thread_cpu()-c0;
  struct tpacket_stats st; socklen_t l=sizeof st; getsockopt(s,SOL_PACKET,PACKET_STATISTICS,&st,&l);
  printf("{\"mode\":%d,",mode); fflush(stdout);
  fprintf(stdout,"\"kernel_drops\":%u,",st.tp_drops);
  return 0; }
int main(int argc,char**argv){
  mode=atoi(argv[1]); double secs=atof(argv[2]);
  int sink1=socket(AF_INET,SOCK_DGRAM,0), sink2=socket(AF_INET,SOCK_DGRAM,0);
  struct sockaddr_in a={.sin_family=AF_INET,.sin_port=htons(53),.sin_addr.s_addr=htonl(0x7f000001)}; bind(sink1,(void*)&a,sizeof a); a.sin_port=htons(7000); bind(sink2,(void*)&a,sizeof a);
  int small=4096; setsockopt(sink1,SOL_SOCKET,SO_RCVBUF,&small,4); setsockopt(sink2,SOL_SOCKET,SO_RCVBUF,&small,4);
  pthread_t ts,tc; if(mode>=0) pthread_create(&tc,0,capture,0); usleep(200000);
  struct rusage r0,r1; getrusage(RUSAGE_SELF,&r0); double t0=now(); unsigned long s0=sent;
  pthread_create(&ts,0,sender,0); usleep((useconds_t)(secs*1e6)); stop=1; pthread_join(ts,0); double t1=now(); getrusage(RUSAGE_SELF,&r1);
  if(mode>=0) pthread_join(tc,0); else printf("{\"mode\":%d,",mode);
  double el=t1-t0;
  printf("\"secs\":%.3f,\"sent_per_s\":%.0f,\"captured_per_s\":%.0f,\"matched_per_s\":%.0f,\"capture_cpu_frac\":%.3f,\"proc_cpu_s\":%.3f}\n",
    el,(sent-s0)/el,captured/el,matched/el,cap_cpu/el,(r1.ru_utime.tv_sec+r1.ru_stime.tv_sec+(r1.ru_utime.tv_usec+r1.ru_stime.tv_usec)*1e-6)-(r0.ru_utime.tv_sec+r0.ru_stime.tv_sec+(r0.ru_utime.tv_usec+r0.ru_stime.tv_usec)*1e-6));
  return 0; }

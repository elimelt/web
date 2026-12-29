// Which names does a Redis HyperLogLog remember? Hash and register layout as in
// Redis 7.0 hyperloglog.c: MurmurHash64A, seed 0xadc83b19, low 14 bits = register,
// rank = 1 + trailing zeros of the remaining 50 bits.
//   ./redis_witness all N        prints "user:0".."user:N-1"
//   ./redis_witness witness N    prints one name per nonempty register, the first with its top rank
//   ./redis_witness hidden K     prints K names that all land in register 0 with rank 1
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
static uint64_t mur(const void *key,int len,unsigned seed){
  const uint64_t m=0xc6a4a7935bd1e995ULL;const int r=47;uint64_t h=seed^(len*m);
  const uint8_t*d=key,*e=d+(len-(len&7));
  while(d!=e){uint64_t k;memcpy(&k,d,8);k*=m;k^=k>>r;k*=m;h^=k;h*=m;d+=8;}
  switch(len&7){case 7:h^=(uint64_t)d[6]<<48;case 6:h^=(uint64_t)d[5]<<40;case 5:h^=(uint64_t)d[4]<<32;
  case 4:h^=(uint64_t)d[3]<<24;case 3:h^=(uint64_t)d[2]<<16;case 2:h^=(uint64_t)d[1]<<8;case 1:h^=d[0];h*=m;}
  h^=h>>r;h*=m;h^=h>>r;return h;}
static void reg(const char*s,int*j,int*q){uint64_t h=mur(s,strlen(s),0xadc83b19U);*j=h&16383;h>>=14;h|=1ULL<<50;*q=__builtin_ctzll(h)+1;}
int main(int c,char**v){long n=atol(v[2]);char s[64];int j,q;
  if(v[1][0]=='a'){for(long i=0;i<n;i++)printf("user:%ld\n",i);return 0;}
  if(v[1][0]=='h'){long k=0;for(long i=0;k<n;i++){sprintf(s,"user:%ld",i);reg(s,&j,&q);if(!j&&q==1){puts(s);k++;}}return 0;}
  static int M[16384];static long W[16384];
  for(long i=0;i<n;i++){sprintf(s,"user:%ld",i);reg(s,&j,&q);if(q>M[j]){M[j]=q;W[j]=i;}}
  for(j=0;j<16384;j++)if(M[j])printf("user:%ld\n",W[j]);}

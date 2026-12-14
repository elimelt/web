// corerelo OBJ [BTF] : open with an optional custom target BTF and print libbpf's CO-RE relocation log
#include <stdio.h>
#include <string.h>
#include <stdarg.h>
#include <bpf/libbpf.h>
static int pr(enum libbpf_print_level l,const char*f,va_list a){ char b[1024]; vsnprintf(b,sizeof b,f,a); if(strstr(b,"relo #")||strstr(b,"CO-RE")) fputs(b,stdout); return 0; }
int main(int argc,char**argv){ libbpf_set_print(pr);
  LIBBPF_OPTS(bpf_object_open_opts,oo,.btf_custom_path=argc>2?argv[2]:NULL);
  struct bpf_object*o=bpf_object__open_file(argv[1],&oo); int e=bpf_object__load(o); printf("load=%d\n",e); return 0; }

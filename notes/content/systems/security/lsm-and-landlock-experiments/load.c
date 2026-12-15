#include <bpf/libbpf.h>
#include <stdio.h>
#include <unistd.h>
int main(){ struct bpf_object*o=bpf_object__open_file("lsm.bpf.o",0); if(!o){perror("open");return 1;}
 if(bpf_object__load(o)){printf("load failed\n");return 1;}
 struct bpf_program*p; bpf_object__for_each_program(p,o){ struct bpf_link*l=bpf_program__attach(p); printf("%s attach %s\n",bpf_program__name(p), libbpf_get_error(l)?"FAIL":"ok");}
 return 0;}

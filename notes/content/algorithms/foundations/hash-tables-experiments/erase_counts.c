/* erase_counts.c: gcc -O2 -o erase_counts erase_counts.c -lm
 * 1. keys made unfindable by emptying one random cell of a linear-probing table (no tombstone),
 *    against the mean displacement, which it must equal: a key d cells from home has d keys in its way.
 * 2. share of erases for which Abseil's rule may write kEmpty. */
#include <math.h>
#include "ht.h"
int main(void){
  double as[]={0.5,0.75,0.875,0.9};
  for(int ai=0;ai<4;ai++){ unsigned lg=16; uint64_t m=1u<<lg,n=(uint64_t)(as[ai]*m); double lost=0,disp=0,none=0; long mx=0;
    lp_t t=lp_new(lg,99,0); sw_t s=sw_new(lg,99);
    for(uint64_t i=0;i<n;i++){ uint64_t k=splitmix_at(7,i)|2; lp_insert(&t,k,0); sw_insert(&s,k,0);}
    long trials=0; for(uint64_t c=0;c<=t.mask;c++) if(t.s[c].k){ uint64_t save=t.s[c].k; t.s[c].k=EMPTY; long l=0;
        for(uint64_t j=(c+1)&t.mask;t.s[j].k;j=(j+1)&t.mask) if(!lp_find(&t,t.s[j].k)) l++;
        t.s[c].k=save; lost+=l; none+=!l; if(l>mx)mx=l; trials++; disp+=(c-lp_home(&t,save))&t.mask; }
    long e=0,tot=0; for(uint64_t i=0;i<=s.mask;i++) if(s.c[i]>=0){ uint64_t b=(i-16)&s.mask; uint32_t ea=sw_match(s.c+i,SW_EMPTY),eb=sw_match(s.c+b,SW_EMPTY);
        e+= ea&&eb&&(__builtin_ctz(ea)+(__builtin_clz(eb)-16))<16; tot++; }
    printf("alpha %.3f  keys lost per naive delete %.3f = mean displacement %.3f, max %ld, harmless %.2f | swiss erase to kEmpty %.3f\n",as[ai],lost/trials,disp/trials,mx,none/trials,(double)e/tot);
    lp_free(&t); sw_free(&s); }
}

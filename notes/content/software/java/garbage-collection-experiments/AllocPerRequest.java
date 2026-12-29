// bytes allocated per request by GcBench.request, after a tiny cache is filled
import java.util.*;
public class AllocPerRequest { public static void main(String[] x) throws Exception{ GcBench.readSize=4; GcBench.garbageBytes=4096; GcBench.churn=0.05; var r=new SplittableRandom(1); int n=20000; var c=new GcBench.Entry[n]; for(int i=0;i<n;i++) c[i]=GcBench.newEntry(i,r); GcBench.cache=c;
 var b=(com.sun.management.ThreadMXBean)java.lang.management.ManagementFactory.getThreadMXBean(); long s=0; for(int i=0;i<100000;i++) s+=GcBench.request(r); long b0=b.getCurrentThreadAllocatedBytes(); int N=1_000_000; for(int i=0;i<N;i++) s+=GcBench.request(r); System.out.println("bytes/request "+(b.getCurrentThreadAllocatedBytes()-b0)/(double)N+" "+(s&1)); } }

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Locale;
import java.util.SplittableRandom;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.locks.LockSupport;

/**
 * A cache-like workload with a controllable live set and allocation rate.
 *
 * The live set is an array of Entry objects (each about 750 bytes in 10 objects).
 * A request reads a few random entries, allocates short-lived garbage, and with
 * probability `churn` replaces one entry, so old objects die and the new entry is
 * referenced from an old array (an old-to-young pointer).
 *
 * Phases in one JVM: fill, System.gc(), warmup, closed loop (max throughput),
 * open loop at a fixed request rate (latency measured from the intended start
 * time, so a pause is charged to every request that should have started during it).
 *
 * Output: one JSON object on stdout.
 */
public final class GcBench {
    static final int PAYLOAD_INTS = 128;
    static final int CHAIN = 8;

    static final class Node {
        final Node next;
        final long v;
        Node(Node next, long v) { this.next = next; this.v = v; }
    }

    static final class Entry {
        final long key;
        final int[] payload;
        final Node chain;
        Entry(long key, int[] payload, Node chain) { this.key = key; this.payload = payload; this.chain = chain; }
    }

    static Entry newEntry(long key, SplittableRandom r) {
        int[] p = new int[PAYLOAD_INTS];
        for (int i = 0; i < p.length; i++) p[i] = r.nextInt();
        Node c = null;
        for (int i = 0; i < CHAIN; i++) c = new Node(c, r.nextLong());
        return new Entry(key, p, c);
    }

    /** Log-bucketed latency histogram, 1% relative precision. */
    static final class Hist {
        static final double BASE = Math.log(1.01);
        final long[] counts = new long[3000];
        long n, max;
        void record(long ns) {
            if (ns < 1) ns = 1;
            int i = (int) (Math.log(ns) / BASE);
            if (i >= counts.length) i = counts.length - 1;
            counts[i]++; n++;
            if (ns > max) max = ns;
        }
        void add(Hist o) {
            for (int i = 0; i < counts.length; i++) counts[i] += o.counts[i];
            n += o.n; max = Math.max(max, o.max);
        }
        /** Upper bound of the bucket holding quantile q, in ns. */
        double quantile(double q) {
            long target = (long) Math.ceil(q * n);
            long seen = 0;
            for (int i = 0; i < counts.length; i++) {
                seen += counts[i];
                if (seen >= target && counts[i] > 0) return Math.min(Math.exp((i + 1) * BASE), max);
            }
            return max;
        }
    }

    static volatile Entry[] cache;
    static volatile long sink;

    static int readSize;      // entries read per request
    static int garbageBytes;  // short-lived bytes per request (approx.)
    static double churn;      // probability a request replaces one entry

    static long request(SplittableRandom r) {
        Entry[] c = cache;
        int n = c.length;
        long acc = 0;
        for (int j = 0; j < readSize; j++) {
            Entry e = c[r.nextInt(n)];
            int[] p = e.payload;
            for (int i = 0; i < p.length; i += 4) acc += p[i];
            for (Node x = e.chain; x != null; x = x.next) acc ^= x.v;
        }
        // short-lived garbage: one buffer plus small objects in a list
        byte[] buf = new byte[garbageBytes / 2];
        buf[r.nextInt(buf.length)] = (byte) acc;
        int smalls = (garbageBytes / 2) / 40;
        ArrayList<Node> tmp = new ArrayList<>(smalls);
        Node prev = null;
        for (int i = 0; i < smalls; i++) { prev = new Node(prev, acc + i); tmp.add(prev); }
        acc += tmp.get(r.nextInt(smalls)).v + buf[0];
        if (r.nextDouble() < churn) {
            int k = r.nextInt(n);
            c[k] = newEntry(k, r);
        }
        return acc;
    }

    // ---- thread CPU accounting from /proc (includes JVM-internal GC threads) ----
    static String procThreads() {
        StringBuilder sb = new StringBuilder("[");
        try (var ds = Files.newDirectoryStream(Path.of("/proc/self/task"))) {
            boolean first = true;
            for (Path t : ds) {
                try {
                    String comm = Files.readString(t.resolve("comm")).trim();
                    String stat = Files.readString(t.resolve("stat"));
                    String[] f = stat.substring(stat.lastIndexOf(')') + 2).split(" ");
                    long ticks = Long.parseLong(f[11]) + Long.parseLong(f[12]); // utime+stime
                    if (!first) sb.append(',');
                    first = false;
                    sb.append("{\"tid\":").append(t.getFileName()).append(",\"name\":\"")
                      .append(comm.replace("\\", "").replace("\"", "")).append("\",\"ticks\":").append(ticks).append('}');
                } catch (IOException | RuntimeException ignored) { }
            }
        } catch (IOException e) { }
        return sb.append(']').toString();
    }

    static long uptimeMs() { return ManagementFactory.getRuntimeMXBean().getUptime(); }

    public static void main(String[] args) throws Exception {
        int liveMb = 200, threads = 2;
        double warmupS = 5, closedS = 10, openS = 12;
        double openRate = 0; // requests/s across all threads; 0 = skip open loop
        readSize = 4; garbageBytes = 8192; churn = 0.05;
        long seed = 1;
        for (int i = 0; i < args.length; i += 2) {
            String k = args[i], v = args[i + 1];
            switch (k) {
                case "--live-mb" -> liveMb = Integer.parseInt(v);
                case "--threads" -> threads = Integer.parseInt(v);
                case "--warmup" -> warmupS = Double.parseDouble(v);
                case "--closed" -> closedS = Double.parseDouble(v);
                case "--open" -> openS = Double.parseDouble(v);
                case "--open-rate" -> openRate = Double.parseDouble(v);
                case "--reads" -> readSize = Integer.parseInt(v);
                case "--garbage" -> garbageBytes = Integer.parseInt(v);
                case "--churn" -> churn = Double.parseDouble(v);
                case "--seed" -> seed = Long.parseLong(v);
                default -> throw new IllegalArgumentException(k);
            }
        }
        // Entry: 16 (header+key) + 2 refs -> 32 B; int[128] -> 528 B; 8 Nodes x 24 B -> 192 B. ~752 B, 10 objects.
        final int entryBytes = 32 + (16 + 4 * PAYLOAD_INTS) + 24 * CHAIN;
        int n = (int) ((long) liveMb * 1024 * 1024 / (entryBytes + 4));
        SplittableRandom root = new SplittableRandom(seed);
        long t0 = uptimeMs();
        Entry[] c = new Entry[n];
        for (int i = 0; i < n; i++) c[i] = newEntry(i, root);
        cache = c;
        long tFill = uptimeMs();
        System.gc();
        Runtime rt = Runtime.getRuntime();
        long usedAfterGc = rt.totalMemory() - rt.freeMemory();
        long tGc = uptimeMs();

        final int T = threads;
        SplittableRandom[] rnd = new SplittableRandom[T];
        for (int i = 0; i < T; i++) rnd[i] = root.split();

        // warmup + closed loop
        AtomicBoolean measuring = new AtomicBoolean(false);
        AtomicBoolean stop = new AtomicBoolean(false);
        long[] closedCount = new long[T];
        Hist[] closedHist = new Hist[T];
        Thread[] ws = new Thread[T];
        for (int t = 0; t < T; t++) {
            final int id = t;
            closedHist[t] = new Hist();
            ws[t] = new Thread(() -> {
                SplittableRandom r = rnd[id];
                long cnt = 0; long acc = 0;
                Hist h = closedHist[id];
                boolean was = false;
                while (!stop.get()) {
                    boolean m = measuring.get();
                    if (m && !was) { cnt = 0; was = true; }
                    long s = System.nanoTime();
                    acc += request(r);
                    long e = System.nanoTime();
                    if (m) { cnt++; h.record(e - s); }
                }
                closedCount[id] = cnt; sink += acc;
            }, "bench-" + t);
            ws[t].start();
        }
        Thread.sleep((long) (warmupS * 1000));
        String cpu0 = procThreads();
        long ns0 = System.nanoTime();
        long tClosed0 = uptimeMs();
        measuring.set(true);
        Thread.sleep((long) (closedS * 1000));
        stop.set(true);
        long ns1 = System.nanoTime();
        long tClosed1 = uptimeMs();
        for (Thread w : ws) w.join();
        String cpu1 = procThreads();
        long total = 0; for (long x : closedCount) total += x;
        double closedSec = (ns1 - ns0) / 1e9;
        Hist ch = new Hist(); for (Hist h : closedHist) ch.add(h);

        // open loop at a fixed rate
        String openJson = "null";
        if (openRate > 0) {
            final double perThreadInterval = 1e9 * T / openRate; // ns between intended starts per thread
            final long durNs = (long) (openS * 1e9);
            Hist[] oh = new Hist[T];
            long[] late = new long[T];
            String cpu2 = procThreads();
            long tOpen0 = uptimeMs();
            final long start = System.nanoTime() + 1_000_000;
            for (int t = 0; t < T; t++) {
                final int id = t;
                oh[t] = new Hist();
                ws[t] = new Thread(() -> {
                    SplittableRandom r = rnd[id];
                    Hist h = oh[id];
                    long acc = 0;
                    long k = 0;
                    // stagger threads by half an interval
                    double offset = perThreadInterval * id / T;
                    while (true) {
                        long intended = start + (long) (offset + k * perThreadInterval);
                        if (intended - start > durNs) break;
                        long now;
                        while ((now = System.nanoTime()) < intended) {
                            long gap = intended - now;
                            if (gap > 200_000) LockSupport.parkNanos(gap - 100_000);
                            else Thread.yield();
                        }
                        acc += request(r);
                        long done = System.nanoTime();
                        h.record(done - intended);
                        k++;
                    }
                    sink += acc;
                }, "open-" + t);
                ws[t].start();
            }
            for (Thread w : ws) w.join();
            long tOpen1 = uptimeMs();
            String cpu3 = procThreads();
            Hist all = new Hist(); for (Hist h : oh) all.add(h);
            openJson = String.format(Locale.ROOT,
                "{\"rate\":%.1f,\"requests\":%d,\"p50_us\":%.2f,\"p99_us\":%.2f,\"p999_us\":%.2f,\"max_us\":%.2f,\"t0_ms\":%d,\"t1_ms\":%d,\"cpu_start\":%s,\"cpu_end\":%s}",
                openRate, all.n, all.quantile(0.5) / 1e3, all.quantile(0.99) / 1e3, all.quantile(0.999) / 1e3, all.max / 1e3,
                tOpen0, tOpen1, cpu2, cpu3);
        }

        System.out.printf(Locale.ROOT,
            "{\"live_mb_target\":%d,\"entries\":%d,\"entry_bytes\":%d,\"used_after_gc_mb\":%.1f,\"threads\":%d,"
            + "\"reads\":%d,\"garbage\":%d,\"churn\":%.4f,\"fill_ms\":%d,\"gc_ms\":%d,"
            + "\"closed\":{\"seconds\":%.3f,\"requests\":%d,\"rps\":%.1f,\"svc_p50_us\":%.2f,\"svc_p99_us\":%.2f,\"svc_p999_us\":%.2f,\"svc_max_us\":%.2f,"
            + "\"t0_ms\":%d,\"t1_ms\":%d,\"cpu_start\":%s,\"cpu_end\":%s},\"open\":%s,\"sink\":%d}%n",
            liveMb, n, entryBytes, usedAfterGc / 1048576.0, T, readSize, garbageBytes, churn, tFill - t0, tGc - tFill,
            closedSec, total, total / closedSec, ch.quantile(0.5) / 1e3, ch.quantile(0.99) / 1e3, ch.quantile(0.999) / 1e3, ch.max / 1e3,
            tClosed0, tClosed1, cpu0, cpu1, openJson, sink & 1);
    }
}

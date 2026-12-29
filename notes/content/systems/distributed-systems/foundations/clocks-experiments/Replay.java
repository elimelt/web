import java.util.Scanner;

/**
 * Runs VectorClock and HybridClock over runs read from standard input and
 * prints, for each event: its vector, its hybrid stamp, and for every event of
 * the run whether this one happened before it. The figures' test compares that
 * with a second implementation.
 *
 * Input, repeated: "servers events", then per event "server clock sender",
 * where sender is the index of the event that sent the message, or -1.
 */
public class Replay {
  public static void main(String[] args) {
    Scanner in = new Scanner(System.in);
    StringBuilder out = new StringBuilder();
    while (in.hasNextInt()) {
      int n = in.nextInt(), events = in.nextInt();
      VectorClock[] v = new VectorClock[n];
      HybridClock[] h = new HybridClock[n];
      for (int i = 0; i < n; i++) {
        v[i] = new VectorClock(i, n);
        h[i] = new HybridClock();
      }
      int[][] vs = new int[events][];
      long[] ls = new long[events];
      int[] cs = new int[events];
      for (int e = 0; e < events; e++) {
        int p = in.nextInt();
        long now = in.nextLong();
        int from = in.nextInt();
        if (from >= 0) {
          v[p].receive(vs[from]);
          h[p].receive(ls[from], cs[from], now);
          // send() would tick again, so read the clock itself.
          vs[e] = read(v[p], n);
        } else {
          vs[e] = v[p].send();
          h[p].tick(now);
        }
        ls[e] = h[p].l;
        cs[e] = h[p].c;
      }
      for (int e = 0; e < events; e++) {
        for (int j = 0; j < n; j++) out.append(j > 0 ? "," : "").append(vs[e][j]);
        out.append(' ').append(ls[e]).append('.').append(cs[e]).append(' ');
        for (int o = 0; o < events; o++) out.append(VectorClock.happenedBefore(vs[e], vs[o]) ? 1 : 0);
        out.append('\n');
      }
    }
    System.out.print(out);
  }

  /** The clock's current value, which the class keeps private. */
  private static int[] read(VectorClock v, int n) {
    try {
      java.lang.reflect.Field f = VectorClock.class.getDeclaredField("clock");
      f.setAccessible(true);
      return ((int[]) f.get(v)).clone();
    } catch (ReflectiveOperationException e) {
      throw new IllegalStateException(e);
    }
  }
}

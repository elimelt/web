public class VectorClock {
  private final int[] clock;
  private final int id;

  public VectorClock(int id, int n) {
    this.id = id;
    this.clock = new int[n];
  }

  // A local event.
  public void tick() {
    clock[id]++;
  }

  // A send: tick, then attach a copy to the message.
  public int[] send() {
    tick();
    return clock.clone();
  }

  // A receive: take the larger counts, then tick.
  public void receive(int[] sender) {
    for (int j = 0; j < clock.length; j++)
      clock[j] = Math.max(clock[j], sender[j]);
    tick();
  }

  // Could the event stamped a have influenced b?
  public static boolean happenedBefore(int[] a, int[] b) {
    boolean strictlyLess = false;
    for (int j = 0; j < a.length; j++) {
      if (a[j] > b[j]) return false;
      if (a[j] < b[j]) strictlyLess = true;
    }
    return strictlyLess;
  }
}

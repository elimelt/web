import java.util.Arrays;

public class VectorClock {
  final int[] clock; // one count per server
  final int id;      // which of them is ours

  VectorClock(int id, int n) {
    this.id = id;
    clock = new int[n];
  }

  // A local event.
  void tick() {
    clock[id]++;
  }

  // A send: count it, attach a copy to the message.
  int[] send() {
    tick();
    return clock.clone();
  }

  // On receiving a message with its sender's counts.
  // clock is ours; tick() adds one for this line.
  void receive(int[] sender) {
    for (int j = 0; j < clock.length; j++)
      clock[j] = Math.max(clock[j], sender[j]);
    tick();
  }

  // Could the event stamped a have influenced b?
  static boolean happenedBefore(int[] a, int[] b) {
    for (int j = 0; j < a.length; j++)
      if (a[j] > b[j]) return false;
    return !Arrays.equals(a, b);
  }
}

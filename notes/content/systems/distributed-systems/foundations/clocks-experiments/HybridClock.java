public class HybridClock {
  // The largest clock reading heard of.
  long l = 0;
  // Orders the events that share l.
  int c = 0;

  // A local event or a send.
  // now is this server's clock.
  void tick(long now) {
    if (now > l) { l = now; c = 0; }
    else c++;
  }

  // A message brings its sender's l and c.
  void receive(long ml, int mc, long now) {
    long top = Math.max(l, ml);
    top = Math.max(top, now);
    int ours = l == top ? c : -1;
    int theirs = ml == top ? mc : -1;
    l = top;
    c = Math.max(ours, theirs) + 1;
  }
}

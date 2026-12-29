public class HybridClock {
  long l = 0; // largest clock reading heard of
  int c = 0;  // orders the events that share l

  // A local event or a send; now is this server's clock.
  void tick(long now) {
    if (now > l) { l = now; c = 0; }
    else c++;
  }

  // A receive: the message carries its sender's l and c.
  void receive(long ml, int mc, long now) {
    long top = Math.max(now, Math.max(l, ml));
    int seen = Math.max(l == top ? c : -1,
                        ml == top ? mc : -1);
    l = top;
    c = seen + 1;
  }
}

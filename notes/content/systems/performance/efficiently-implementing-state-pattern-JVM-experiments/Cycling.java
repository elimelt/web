import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.LongAdder;

/**
 * A document that goes back to draft after it is published, so that every call
 * wants to move it. Each state carries its step number, one more than the state
 * it was made from, so the last one tells how many moves the document kept.
 * These are counts of calls. Nothing here is timed.
 */
public class Cycling {
  enum Name { DRAFT, MODERATION, PUBLISHED }

  record State(Name name, long step) {
    State next() { return new State(Name.values()[(name.ordinal() + 1) % 3], step + 1); }
  }

  interface Holder { boolean move(); State now(); }

  static class Plain implements Holder {
    State state = new State(Name.DRAFT, 0);
    public boolean move() { state = state.next(); return true; }
    public State now() { return state; }
  }

  static class Volatile implements Holder {
    volatile State state = new State(Name.DRAFT, 0);
    public boolean move() { state = state.next(); return true; }
    public State now() { return state; }
  }

  static class Cas implements Holder {
    final AtomicReference<State> state = new AtomicReference<>(new State(Name.DRAFT, 0));
    public boolean move() { State s = state.get(); return state.compareAndSet(s, s.next()); }
    public State now() { return state.get(); }
  }

  static void run(int threads, int calls, Holder doc) throws InterruptedException {
    var go = new CountDownLatch(1);
    var claimed = new LongAdder();
    var all = new Thread[threads];
    for (int t = 0; t < threads; t++) {
      all[t] = new Thread(() -> {
        try {
          go.await();
        } catch (InterruptedException e) {
          throw new IllegalStateException(e);
        }
        long mine = 0;
        for (int i = 0; i < calls; i++) if (doc.move()) mine++;
        claimed.add(mine);
      });
      all[t].start();
    }
    go.countDown();
    for (var t : all) t.join();
    System.out.printf("%d thread(s), %-8s: calls %d, claimed %d, kept %d%n", threads,
        doc.getClass().getSimpleName(), (long) threads * calls, claimed.sum(), doc.now().step());
  }

  public static void main(String[] args) throws InterruptedException {
    run(1, 1_000_000, new Plain());
    for (int i = 0; i < 10; i++) {
      run(4, 1_000_000, new Plain());
      run(4, 1_000_000, new Volatile());
      run(4, 1_000_000, new Cas());
    }
  }
}

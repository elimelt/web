import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BiConsumer;
import java.util.function.Supplier;

/**
 * Stalled.java with two real threads and a volatile field. Latches hold A
 * between its read and its write, so the result is the same on every run.
 */
public class Regress {
  static volatile InlineStatePattern.DocumentState field = InlineStatePattern.DocumentState.DRAFT;
  static final AtomicReference<InlineStatePattern.DocumentState> ref =
      new AtomicReference<>(InlineStatePattern.DocumentState.DRAFT);

  static void step(Supplier<InlineStatePattern.DocumentState> read,
      BiConsumer<InlineStatePattern.DocumentState, InlineStatePattern.DocumentState> write, Runnable between) {
    var s = read.get();
    var n = s.nextState();
    between.run();
    if (n != s) write.accept(s, n);
  }

  static void play(String name, Supplier<InlineStatePattern.DocumentState> read,
      BiConsumer<InlineStatePattern.DocumentState, InlineStatePattern.DocumentState> write) throws InterruptedException {
    var aHasRead = new CountDownLatch(1);
    var published = new CountDownLatch(1);
    var a = new Thread(() -> step(read, write, () -> {
      aHasRead.countDown();
      try {
        published.await();
      } catch (InterruptedException e) {
        throw new IllegalStateException(e);
      }
    }));
    a.start();
    aHasRead.await();
    step(read, write, () -> {});
    step(read, write, () -> {});
    var before = read.get();
    published.countDown();
    a.join();
    System.out.println(name + ": " + before + " -> " + read.get());
  }

  public static void main(String[] args) throws InterruptedException {
    play("volatile field", () -> field, (s, n) -> field = n);
    play("compareAndSet", ref::get, ref::compareAndSet);
  }
}

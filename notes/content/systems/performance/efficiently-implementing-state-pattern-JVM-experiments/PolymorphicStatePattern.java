import java.util.concurrent.atomic.AtomicReference;

/** Rebuilt from a description. The class that was timed in 2024 is lost. */
public class PolymorphicStatePattern {
  interface State { String handle(String title); State nextState(); }

  static class Draft implements State {
    public String handle(String t) { return "Draft: " + t; }
    public State nextState() { return new Moderation(); }
  }
  static class Moderation implements State {
    public String handle(String t) { return "Moderation: " + t; }
    public State nextState() { return new Published(); }
  }
  static class Published implements State {
    public String handle(String t) { return "Published: " + t; }
    public State nextState() { return this; }
  }

  static class Document {
    final AtomicReference<State> state =
        new AtomicReference<>(new Draft());
    final String title;
    Document(String title) { this.title = title; }

    String handleState() {
      State s = state.get();
      State n = s.nextState();
      if (n != s) state.compareAndSet(s, n);
      return n.handle(title);
    }
  }
}

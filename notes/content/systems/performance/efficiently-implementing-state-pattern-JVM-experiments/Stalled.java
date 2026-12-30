/** Thread A reads the state and is held up while B publishes. One thread plays both. */
public class Stalled {
  public static void main(String[] args) {
    var doc = new InlineStatePattern.Document("t");
    // A reads DRAFT, and is held up
    var a = doc.state;
    // B calls twice and publishes
    doc.handleState();
    doc.handleState();
    // A carries on
    var n = a.nextState();
    if (n != a) doc.state = n;
    System.out.println("assignment: " + doc.state);

    var safe = new PolymorphicStatePattern.Document("t");
    var s = safe.state.get();
    safe.handleState();
    safe.handleState();
    boolean moved = safe.state.compareAndSet(s, s.nextState());
    System.out.println("compareAndSet: "
        + safe.state.get().getClass().getSimpleName()
        + ", moved: " + moved);
  }
}

import java.util.function.Supplier;

/**
 * How often does each design write its state in N calls from one thread? A write
 * happens only when the state changes, so it is enough to look before and after.
 *   sh run.sh
 */
public class CountMoves {
  static void count(String name, int calls, Supplier<String> call, Supplier<Object> state) {
    long moves = 0;
    String last = null;
    for (int i = 0; i < calls; i++) {
      Object before = state.get();
      last = call.get();
      if (state.get() != before) moves++;
    }
    System.out.println(name + ": " + moves + " moves in " + calls + " calls, last result: " + last);
  }

  public static void main(String[] args) {
    int calls = 10_000_000;
    var inline = new InlineStatePattern.Document("Single-threaded Test");
    var poly = new PolymorphicStatePattern.Document("Single-threaded Test");
    count("inline", calls, inline::handleState, () -> inline.state);
    count("polymorphic", calls, poly::handleState, poly.state::get);
    // The same calls on a document that goes back to draft after it is published.
    String[] ring = {"Draft", "Moderation", "Published"};
    int at = 0;
    for (int i = 0; i < calls; i++) at = (at + 1) % 3;
    System.out.println("a ring of three: " + calls + " moves, last result: " + ring[at]);
  }
}

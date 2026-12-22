// Records what HashSet, TreeSet and List.sort do with a Card record under
// random comparator chains, for the comparator-treeset figure's test.
// Run: java CardSets.java > fixtures.json   (OpenJDK 21)
import java.util.*;

public class CardSets {
  enum Suit { HEARTS, DIAMONDS, CLUBS, SPADES }
  record Card(Suit suit, int rank) {}

  static String s(Card c) { return "[" + c.suit().ordinal() + "," + c.rank() + "]"; }
  static String list(Iterable<Card> cs) {
    StringJoiner j = new StringJoiner(",", "[", "]");
    for (Card c : cs) j.add(s(c));
    return j.toString();
  }

  public static void main(String[] args) {
    Random rnd = new Random(20261222L);
    StringJoiner out = new StringJoiner(",\n", "[\n", "\n]\n");
    for (int t = 0; t < 200; t++) {
      // A chain of up to two distinct keys, each possibly reversed.
      List<String> keys = new ArrayList<>(List.of("rank", "suit"));
      Collections.shuffle(keys, rnd);
      int len = rnd.nextInt(3);
      Comparator<Card> cmp = null;
      StringJoiner chain = new StringJoiner(",", "[", "]");
      for (int k = 0; k < len; k++) {
        boolean rev = rnd.nextBoolean();
        Comparator<Card> c = keys.get(k).equals("rank") ? Comparator.comparingInt(Card::rank) : Comparator.comparing(Card::suit);
        if (rev) c = c.reversed();
        cmp = cmp == null ? c : cmp.thenComparing(c);
        chain.add("{\"key\":\"" + keys.get(k) + "\",\"reversed\":" + rev + "}");
      }
      if (cmp == null) cmp = (a, b) -> 0;
      // Cards from a small pool, so duplicates and ties are common.
      int n = rnd.nextInt(16);
      int ranks = 2 + rnd.nextInt(12);
      List<Card> seq = new ArrayList<>();
      for (int i = 0; i < n; i++) seq.add(new Card(Suit.values()[rnd.nextInt(4)], 1 + rnd.nextInt(ranks)));
      Set<Card> hash = new HashSet<>();
      TreeSet<Card> tree = new TreeSet<>(cmp);
      List<Card> sorted = new ArrayList<>();
      StringJoiner added = new StringJoiner(",", "[", "]");
      for (Card c : seq) {
        hash.add(c);
        added.add(String.valueOf(tree.add(c)));
        sorted.add(c);
      }
      sorted.sort(cmp);
      Card probe = new Card(Suit.values()[rnd.nextInt(4)], 1 + rnd.nextInt(ranks));
      out.add("{\"chain\":" + chain + ",\"seq\":" + list(seq) + ",\"hashSize\":" + hash.size()
        + ",\"tree\":" + list(tree) + ",\"treeAdded\":" + added + ",\"sorted\":" + list(sorted)
        + ",\"probe\":" + s(probe) + ",\"hashContains\":" + hash.contains(probe) + ",\"treeContains\":" + tree.contains(probe)
        + ",\"setsEqual\":[" + hash.equals(tree) + "," + tree.equals(hash) + "]}");
    }
    System.out.print(out);
  }
}

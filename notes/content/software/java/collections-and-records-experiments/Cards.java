// Every claim the page makes about lists, records and sets, as a check.
// Run: java -ea Cards.java > cards-output.txt     (OpenJDK 21)
import java.util.*;
import java.util.function.Supplier;
import java.util.stream.Stream;

class Cards {
  static final Card TWO_HEARTS = new Card(Suit.HEARTS, 2);
  static final Card TWO_SPADES = new Card(Suit.SPADES, 2);
  static final Card NINE_CLUBS = new Card(Suit.CLUBS, 9);
  static final Card KING_SPADES = new Card(Suit.SPADES, 13);
  static final Card ACE_SPADES = new Card(Suit.SPADES, 1);

  static void lists() {
    Card[] dealt = {TWO_HEARTS, NINE_CLUBS, KING_SPADES};
    List<Card> src = new ArrayList<>(List.of(dealt));

    var a = Arrays.asList(dealt);
    var b = Collections.unmodifiableList(src);
    var c = List.of(dealt);
    var d = List.copyOf(src);

    dealt[0] = ACE_SPADES;
    src.set(0, ACE_SPADES);

    say("asList shows the ace", a.get(0) == ACE_SPADES);
    say("unmodifiableList shows the ace", b.get(0) == ACE_SPADES);
    say("List.of shows the ace", c.get(0) == ACE_SPADES);
    say("copyOf shows the ace", d.get(0) == ACE_SPADES);
    a.set(0, TWO_HEARTS);
    say("asList writes through to the array", dealt[0] == TWO_HEARTS);
    say("copyOf(copyOf(x)) is the same object", List.copyOf(d) == d);
    say("a list of ints, by asList, has size", Arrays.asList(new int[] {1, 2, 3}).size());
  }

  static void lost() {
    var cards = new ArrayList<>(List.of(TWO_HEARTS));
    var loose = new Loose(cards);
    var table = new HashSet<>(Set.of(loose));

    cards.add(TWO_SPADES);
    boolean found = table.contains(loose);
    say("Loose found after its list grew", found);
    say("size", table.size());
    say("the stored hand is the same object", table.iterator().next() == loose);
    say("remove", table.remove(loose));
    say("size after remove", table.size());
    var grows = new ArrayList<>(List.of(TWO_HEARTS));
    var outer = List.of(grows);
    var lists = new HashSet<>(Set.of(outer));
    grows.add(TWO_SPADES);
    say("List.of(cards) found after cards grew", lists.contains(outer));

    var own = new ArrayList<>(List.of(TWO_HEARTS));
    var hand = new Hand(own);
    var safe = new HashSet<>(Set.of(hand));
    own.add(TWO_SPADES);
    say("Hand found after the caller's list grew", safe.contains(hand));
    say("Hand's size", hand.cards().size());
    say("hand.cards().add", tried(() -> hand.cards().add(NINE_CLUBS)));
    say("two arrays, equal contents", new Arr(new int[] {1}).equals(new Arr(new int[] {1})));
  }

  static void order() {
    var byRank = Comparator.comparingInt(Card::rank);
    var tree = new TreeSet<>(byRank);
    tree.addAll(List.of(TWO_SPADES, TWO_HEARTS, NINE_CLUBS, TWO_SPADES));
    say("tree by rank", tree);
    say("contains the 2 of clubs", tree.contains(new Card(Suit.CLUBS, 2)));
    var hearts = new TreeSet<>(byRank);
    hearts.add(TWO_HEARTS);
    var spades = new HashSet<>(Set.of(TWO_SPADES));
    say("tree {2 of hearts} equals hash {2 of spades}", hearts.equals(spades));
    say("and the other way round", spades.equals(hearts));
  }

  static void others() {
    say("new Card(CLUBS, 14)", tried(() -> new Card(Suit.CLUBS, 14)));
    say("a card prints as", TWO_HEARTS);
    say("Set.of(1, 1)", tried(() -> Set.of(1, 1)));
    say("Map.of(1, .., 1, ..)", tried(() -> Map.of(1, "one", 1, "uno")));
    say("Set.copyOf(List.of(1, 1))", Set.copyOf(List.of(1, 1)));
    say("List.of(1).contains(null)", tried(() -> List.of(1).contains(null)));
    say("toList().contains(null)", tried(() -> Stream.of(1).toList().contains(null)));
    say("List.of(1).addAll(List.of())", tried(() -> List.of(1).addAll(List.of())));
    say("asList(1).addAll(List.of())", tried(() -> Arrays.asList(1).addAll(List.of())));
  }

  static void sorting() {
    var cards = List.of(
      new Card(Suit.CLUBS, 4),
      new Card(Suit.DIAMONDS, 3),
      new Card(Suit.HEARTS, 2),
      new Card(Suit.SPADES, 5));

    var expected = List.of(
      new Card(Suit.HEARTS, 2),
      new Card(Suit.DIAMONDS, 3),
      new Card(Suit.CLUBS, 4),
      new Card(Suit.SPADES, 5));

    var sorted = cards.stream().sorted().toList();

    assert sorted.equals(expected);
    say("Collections.sort(cards)", tried(() -> { Collections.sort(cards); return cards; }));
  }

  static String tried(Supplier<Object> s) {
    try { return String.valueOf(s.get()); }
    catch (RuntimeException e) { return e.toString(); }
  }

  static void say(String what, Object value) { System.out.println(what + ": " + value); }

  public static void main(String[] args) {
    boolean ea = false;
    assert ea = true;
    if (!ea) throw new IllegalStateException("run with java -ea");
    lists();
    lost();
    order();
    others();
    sorting();
  }
}

enum Suit { HEARTS, DIAMONDS, CLUBS, SPADES }

record Card(Suit suit, int rank)
    implements Comparable<Card> {
  static final Comparator<Card> ORDER =
    Comparator.comparingInt(Card::rank)
      .thenComparing(Card::suit);

  Card {
    if (rank < 1 || rank > 13)
      throw new IllegalArgumentException("rank " + rank);
  }

  public int compareTo(Card other) {
    return ORDER.compare(this, other);
  }
}

record Loose(List<Card> cards) {}

record Hand(List<Card> cards) {
  Hand {
    cards = List.copyOf(cards);
  }
}

record Arr(int[] ints) {}

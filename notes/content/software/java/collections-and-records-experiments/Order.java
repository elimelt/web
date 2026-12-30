// The program in the figure about the sort order, and its results with and
// without the second key. Run: java Order.java > order-output.txt
import java.util.*;

class Order {
  enum Suit { HEARTS, DIAMONDS, CLUBS, SPADES }
  static final Suit HEARTS = Suit.HEARTS, CLUBS = Suit.CLUBS, SPADES = Suit.SPADES;
  record Card(Suit suit, int rank) {}

  static void both() {
    var hand = List.of(
      new Card(SPADES, 2),
      new Card(HEARTS, 2),
      new Card(CLUBS, 9),
      new Card(SPADES, 2));

    var order = Comparator
      .comparingInt(Card::rank)
      .thenComparing(Card::suit);

    var tree = new TreeSet<>(order);
    tree.addAll(hand);
    results("rank, suit", hand, order, tree);
  }

  static void rankOnly() {
    var hand = List.of(
      new Card(SPADES, 2),
      new Card(HEARTS, 2),
      new Card(CLUBS, 9),
      new Card(SPADES, 2));

    var order = Comparator
      .comparingInt(Card::rank);

    var tree = new TreeSet<>(order);
    tree.addAll(hand);
    results("rank", hand, order, tree);
  }

  static void results(String keys, List<Card> hand, Comparator<Card> order, TreeSet<Card> tree) {
    System.out.println(keys);
    System.out.println("  hash size " + new HashSet<>(hand).size());
    System.out.println("  tree " + text(tree));
    System.out.println("  sorted " + text(hand.stream().sorted(order).toList()));
    System.out.println("  contains " + tree.contains(new Card(CLUBS, 2)));
  }

  static String text(Collection<Card> cards) {
    var s = new StringJoiner(" ");
    for (var c : cards) s.add(c.rank() + c.suit().name().substring(0, 1));
    return s.toString();
  }

  public static void main(String[] args) {
    both();
    rankOnly();
  }
}

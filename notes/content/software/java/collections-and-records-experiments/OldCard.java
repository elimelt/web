// The class that `record Card(Suit suit, int rank) {}` replaces.
// Run: java -ea OldCard.java
import java.util.Objects;

final class OldCard {
  private final Suit suit;
  private final int rank;

  OldCard(Suit suit, int rank) {
    this.suit = suit;
    this.rank = rank;
  }

  public Suit getSuit() { return suit; }
  public int getRank() { return rank; }

  public String toString() {
    return String.format("%d of %s", rank, suit);
  }

  public boolean equals(Object o) {
    if (o == this) return true;
    if (!(o instanceof OldCard)) return false;
    OldCard c = (OldCard) o;
    return c.suit == suit && c.rank == rank;
  }

  public int hashCode() {
    return Objects.hash(suit, rank);
  }

  public static void main(String[] args) {
    var a = new OldCard(Suit.HEARTS, 2);
    var b = new OldCard(Suit.HEARTS, 2);
    assert a.equals(b) && a.hashCode() == b.hashCode();
    assert !a.equals(new OldCard(Suit.SPADES, 2));
    assert a.toString().equals("2 of HEARTS");
    var r = new Card(Suit.HEARTS, 2);
    assert r.equals(new Card(Suit.HEARTS, 2));
    assert !r.equals(new Card(Suit.SPADES, 2));
    System.out.println(a + " / " + r);
  }
}

enum Suit { HEARTS, DIAMONDS, CLUBS, SPADES }

record Card(Suit suit, int rank) {}

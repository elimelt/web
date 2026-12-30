// The order of Map.of and Set.of differs between runs.
// Run: for i in 1 2 3 4 5 6; do java PrintOrder.java; done > print-order.txt
import java.util.*;

class PrintOrder {
  public static void main(String[] args) {
    System.out.println(Map.of(1, "one", 2, "two", 3, "three") + "  " + Set.of(1, 2, 3, 4, 5));
  }
}

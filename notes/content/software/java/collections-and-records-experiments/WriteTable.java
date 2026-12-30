// Who can still write to each kind of list. Prints the table on the page.
// Run: java WriteTable.java > write-table.txt     (OpenJDK 21)
import java.util.*;
import java.util.function.*;

class WriteTable {
  static String tried(Supplier<Object> s) {
    try { return String.valueOf(s.get()); }
    catch (RuntimeException e) { return e.getClass().getSimpleName(); }
  }

  static Integer[] two() { return new Integer[] {3, 1}; }

  static void row(String name, Function<Integer[], List<Integer>> make) {
    System.out.println(name);
    System.out.println("  set           " + tried(() -> make.apply(two()).set(0, 9)));
    System.out.println("  sort          " + tried(() -> { var l = make.apply(two()); Collections.sort(l); return l; }));
    System.out.println("  add           " + tried(() -> make.apply(two()).add(4)));
    System.out.println("  null element  " + tried(() -> make.apply(new Integer[] {3, null})));
    System.out.println("  source[0] = 7 " + tried(() -> { var a = two(); var l = make.apply(a); a[0] = 7; return l; }));
  }

  public static void main(String[] args) {
    row("Arrays.asList(array)", a -> Arrays.asList(a));
    row("Collections.unmodifiableList(list over array)", a -> Collections.unmodifiableList(Arrays.asList(a)));
    row("List.of(array)", a -> List.of(a));
    row("List.copyOf(list over array)", a -> List.copyOf(Arrays.asList(a)));
    row("stream.toList()", a -> Arrays.stream(a).toList());
  }
}

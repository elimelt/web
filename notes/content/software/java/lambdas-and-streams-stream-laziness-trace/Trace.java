// Records, on OpenJDK 21, which stage of a sequential stream pipeline saw
// which element and in what order, for the stream-laziness-trace figure's
// test. Every pipeline is built over the same source with the same lambdas;
// a peek before each operation and before the terminal operation logs
// "stage value" when an element arrives there (peek changes no stream flags).
// Run: java Trace.java > fixtures.json
import java.util.*;
import java.util.stream.*;

public class Trace {
  static final String[] SOURCE = {"dee", "bo", "ana", "cy", "bo", "al"};
  static final String[] OPS = {"filter", "map", "sorted", "distinct", "limit"};
  static final String[] TERMINALS = {"none", "findFirst", "count", "toList"};

  static String run(List<String> ops, String terminal) {
    List<String> log = new ArrayList<>();
    Stream<String> s = Stream.of(SOURCE);
    for (int i = 0; i < ops.size(); i++) {
      final int stage = i;
      s = s.peek(x -> log.add(stage + " " + x));
      switch (ops.get(i)) {
        case "filter" -> s = s.filter(x -> x.length() == 2);
        case "map" -> s = s.map(String::toUpperCase);
        case "sorted" -> s = s.sorted();
        case "distinct" -> s = s.distinct();
        case "limit" -> s = s.limit(2);
      }
    }
    final int last = ops.size();
    s = s.peek(x -> log.add(last + " " + x));
    String result = switch (terminal) {
      case "findFirst" -> String.valueOf(s.findFirst());
      case "count" -> String.valueOf(s.count());
      case "toList" -> String.valueOf(s.toList());
      default -> "";
    };
    StringJoiner j = new StringJoiner(",", "[", "]");
    for (String e : log) j.add("\"" + e + "\"");
    StringJoiner o = new StringJoiner(",", "[", "]");
    for (String op : ops) o.add("\"" + op + "\"");
    return "{\"ops\":" + o + ",\"terminal\":\"" + terminal + "\",\"log\":" + j + ",\"result\":\"" + result + "\"}";
  }

  public static void main(String[] args) {
    List<List<String>> pipelines = new ArrayList<>();
    pipelines.add(List.of());
    for (int len = 1; len <= 3; len++) {
      List<List<String>> next = new ArrayList<>();
      for (List<String> p : pipelines) if (p.size() == len - 1) for (String op : OPS) {
        List<String> q = new ArrayList<>(p);
        q.add(op);
        next.add(q);
      }
      pipelines.addAll(next);
    }
    Random rnd = new Random(20261222L);
    for (int k = 0; k < 120; k++) {
      int len = 4 + rnd.nextInt(3);
      List<String> q = new ArrayList<>();
      for (int i = 0; i < len; i++) q.add(OPS[rnd.nextInt(OPS.length)]);
      pipelines.add(q);
    }
    StringJoiner out = new StringJoiner(",\n", "[\n", "\n]\n");
    for (List<String> p : pipelines) for (String t : TERMINALS) out.add(run(p, t));
    System.out.print(out);
  }
}

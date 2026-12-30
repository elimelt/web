// Every chain the timetable can be set to: which names each stage received, in
// order, over the note's four names. Records on arrival with peek, as
// Trace.java does, and counts lambda calls inside the lambdas themselves.
import java.util.*;
import java.util.stream.Stream;

public class Stages {
    static final String[] NAMES = {"dee", "bo", "amy", "cy"};
    static final List<String> OPS = List.of("filter", "map", "sorted");

    static List<List<String>> chains() {
        List<List<String>> all = new ArrayList<>(List.of(List.of()));
        for (int i = 0; i < all.size(); i++)
            for (String op : OPS)
                if (!all.get(i).contains(op)) {
                    var longer = new ArrayList<>(all.get(i));
                    longer.add(op);
                    all.add(longer);
                }
        return all;
    }

    static String quoted(Collection<String> xs) {
        return xs.isEmpty() ? "[]" : "[\"" + String.join("\",\"", xs) + "\"]";
    }

    static String run(List<String> ops, String end) {
        List<String> log = new ArrayList<>();
        int[] calls = {0, 0};
        Stream<String> s = Stream.of(NAMES);
        for (int i = 0; i < ops.size(); i++) {
            int stage = i;
            s = s.peek(x -> log.add(stage + " " + x));
            s = switch (ops.get(i)) {
                case "filter" -> s.filter(x -> { calls[0]++; return x.length() == 2; });
                case "map" -> s.map(x -> { calls[1]++; return x.toUpperCase(); });
                default -> s.sorted();
            };
        }
        s = s.peek(x -> log.add(ops.size() + " " + x));
        String result = String.valueOf(switch (end) {
            case "findFirst" -> s.findFirst();
            case "count" -> s.count();
            default -> s.toList();
        });
        return "{\"ops\":%s,\"end\":\"%s\",\"log\":%s,\"filter\":%d,\"map\":%d,\"result\":\"%s\"}"
            .formatted(quoted(ops), end, quoted(log), calls[0], calls[1], result);
    }

    public static void main(String[] args) {
        StringJoiner out = new StringJoiner(",\n", "[\n", "\n]");
        for (var ops : chains())
            for (String end : List.of("findFirst", "toList", "count")) out.add(run(ops, end));
        System.out.println(out);
    }
}

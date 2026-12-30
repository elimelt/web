// The smaller claims in the note, one per line.
import java.util.*;
import java.util.function.Supplier;
import java.util.stream.Stream;

public class Claims {
    static void say(String what, Object value) {
        System.out.println(what + ": " + value);
    }

    static Object tried(Supplier<Object> s) {
        try { return s.get(); } catch (RuntimeException e) { return e.toString(); }
    }

    public static void main(String[] args) {
        // One question, three ways to find the smallest even number.
        List<Integer> numbers = new Random(1).ints(1000, 0, 1_000_000).boxed().toList();
        int[] n = new int[3];
        var a = numbers.stream().sorted((p, q) -> { n[0]++; return p.compareTo(q); }).filter(x -> x % 2 == 0).findFirst();
        var b = numbers.stream().filter(x -> x % 2 == 0).sorted((p, q) -> { n[1]++; return p.compareTo(q); }).findFirst();
        var c = numbers.stream().filter(x -> x % 2 == 0).min((p, q) -> { n[2]++; return p.compareTo(q); });
        say("same answer", a.equals(b) && b.equals(c));
        say("even numbers", numbers.stream().filter(x -> x % 2 == 0).count());
        say("comparisons, sorted then filter then findFirst", n[0]);
        say("comparisons, filter then sorted then findFirst", n[1]);
        say("comparisons, filter then min", n[2]);

        say("first power of two over 100", Stream.iterate(1, i -> i * 2).filter(i -> i > 100).findFirst().get());

        say("three billion as a long", Stream.of(999_999_999, 1_000_000_001, 1_000_000_000).mapToLong(Integer::intValue).sum());

        List<String> names = List.of("dee", "bo", "amy", "cy");
        int[] calls = {0};
        say("count after map", names.stream().map(s -> { calls[0]++; return s.toUpperCase(); }).count());
        say("calls of the map lambda", calls[0]);

        List<String> asked = new ArrayList<>();
        say("allMatch", names.stream().allMatch(s -> { asked.add(s); return s.length() == 3; }));
        say("names allMatch asked about", asked);

        List<String> order = new ArrayList<>();
        Stream.of("bo", "bo", "cy").peek(s -> order.add("read " + s)).distinct().forEach(s -> order.add("out " + s));
        say("distinct", order);

        var growing = new ArrayList<>(List.of("amy"));
        var later = growing.stream();
        growing.add("bo");
        say("added after stream()", later.toList());

        var once = names.stream();
        once.count();
        say("second use", tried(once::count));
    }
}

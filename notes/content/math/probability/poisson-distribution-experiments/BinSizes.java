// Fills java.util.HashMap and reads how many entries each bin of its table holds.
//   find /usr -type f | LC_ALL=C sort > paths.txt
//   java --add-opens java.base/java.util=ALL-UNNAMED BinSizes.java paths.txt
import java.lang.reflect.Field;
import java.nio.file.*;
import java.util.*;

public class BinSizes {
    record Cell(int x, int y) {}

    static Object read(Object o, String name) throws Exception {
        for (Class<?> c = o.getClass(); c != null; c = c.getSuperclass())
            for (Field f : c.getDeclaredFields())
                if (f.getName().equals(name)) { f.setAccessible(true); return f.get(o); }
        throw new NoSuchFieldException(name);
    }

    static void report(String what, Collection<?> keys) throws Exception {
        HashMap<Object, Boolean> map = new HashMap<>();
        for (Object k : keys) map.put(k, true);
        Object[] table = (Object[]) read(map, "table");
        TreeMap<Integer, Integer> bins = new TreeMap<>();
        int trees = 0;
        long pairs = 0, seen = 0;
        for (Object node : table) {
            int size = 0;
            if (node != null && node.getClass().getSimpleName().equals("TreeNode")) trees++;
            for (Object n = node; n != null; n = read(n, "next")) size++;
            bins.merge(size, 1, Integer::sum);
            pairs += (long) size * (size - 1) / 2;
            seen += size;
        }
        if (seen != map.size()) throw new IllegalStateException();
        double n = map.size(), m = table.length, all = n * (n - 1) / 2;
        System.out.printf(Locale.ROOT, "%s%n  keys %d, bins %d, load %.4f, bins kept as trees %d%n  bins by size %s%n", what, map.size(), table.length, n / m, trees, bins);
        System.out.printf(Locale.ROOT, "  pairs in one bin %d; by chance %.1f, standard deviation %.1f%n", pairs, all / m, Math.sqrt(all / m * (1 - 1 / m)));
    }

    public static void main(String[] args) throws Exception {
        System.out.println("Java " + System.getProperty("java.version"));
        List<String> paths = Files.readAllLines(Path.of(args[0]));
        int n = paths.size();
        report("file paths (String)", paths);
        List<Integer> counter = new ArrayList<>(), ids = new ArrayList<>();
        List<Long> pages = new ArrayList<>();
        for (int i = 0; i < n; i++) { counter.add(i); pages.add(0x7f0000000000L + 4096L * i); }
        report("0, 1, 2, ... (Integer)", counter);
        report("page addresses, 4096 apart (Long)", pages);
        List<Cell> grid = new ArrayList<>();
        for (int x = 0; grid.size() < n; x++) for (int y = 0; y < 300 && grid.size() < n; y++) grid.add(new Cell(x, y));
        report("cells (x, y) of a map 300 wide (record of two ints)", grid);
        Random r = new Random(1);
        HashSet<Integer> some = new HashSet<>();
        while (some.size() < n) some.add(r.nextInt());
        report("random Integers, seed 1", some);
    }
}

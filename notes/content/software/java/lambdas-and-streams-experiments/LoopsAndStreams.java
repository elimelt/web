// The loops and streams printed in the note, and what each pair returns for
// the same users. Prints JSON: input, then operation, then [loop, stream].
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

public class LoopsAndStreams {
    record User(String name, String role, boolean admin, int logins) {
        String getName() { return name; }
        String getRole() { return role; }
        boolean isAdmin() { return admin; }
        int getLogins() { return logins; }
        @Override public String toString() { return name; }
    }

    // ---- The two loops the note opens with.

    static List<User> getAdmins(List<User> users) {
        List<User> admins = new ArrayList<>();
        for (User user : users) {
            if (user.isAdmin()) {
                admins.add(user);
            }
        }
        return admins;
    }

    static boolean allAdmins(List<User> users) {
        for (User user : users) {
            if (!user.isAdmin()) {
                return false;
            }
        }
        return true;
    }

    static List<User> getAdminsStream(List<User> users) {
        return users.stream()
            .filter(user -> user.isAdmin())
            .toList();
    }

    static boolean allAdminsStream(List<User> users) {
        return users.stream()
            .allMatch(user -> user.isAdmin());
    }

    // ---- The six pairs.

    static List<User> filterLoop(List<User> users) {
        List<User> out = new ArrayList<>();
        for (User u : users)
            if (u.isAdmin()) out.add(u);
        return out;
    }

    static List<User> filterStream(List<User> users) {
        return users.stream()
            .filter(User::isAdmin)
            .toList();
    }

    static List<String> mapLoop(List<User> users) {
        List<String> out = new ArrayList<>();
        for (User u : users) out.add(u.getName());
        return out;
    }

    static List<String> mapStream(List<User> users) {
        return users.stream()
            .map(User::getName)
            .toList();
    }

    static boolean allLoop(List<User> users) {
        for (User u : users)
            if (!u.isAdmin()) return false;
        return true;
    }

    static boolean allStream(List<User> users) {
        return users.stream()
            .allMatch(User::isAdmin);
    }

    static boolean anyLoop(List<User> users) {
        for (User u : users)
            if (u.isAdmin()) return true;
        return false;
    }

    static boolean anyStream(List<User> users) {
        return users.stream()
            .anyMatch(User::isAdmin);
    }

    static int sumLoop(List<User> users) {
        int sum = 0;
        for (User u : users) sum += u.getLogins();
        return sum;
    }

    static int sumStream(List<User> users) {
        return users.stream()
            .mapToInt(User::getLogins)
            .sum();
    }

    static Map<String, List<User>> groupLoop(List<User> users) {
        Map<String, List<User>> out = new HashMap<>();
        for (User u : users)
            out.computeIfAbsent(u.getRole(),
                k -> new ArrayList<>()).add(u);
        return out;
    }

    static Map<String, List<User>> groupStream(List<User> users) {
        return users.stream().collect(
            Collectors.groupingBy(User::getRole));
    }

    // ---- Running them.

    static final Map<String, List<Function<List<User>, Object>>> PAIRS = new LinkedHashMap<>();
    static {
        PAIRS.put("filter", List.of(LoopsAndStreams::filterLoop, LoopsAndStreams::filterStream));
        PAIRS.put("map", List.of(LoopsAndStreams::mapLoop, LoopsAndStreams::mapStream));
        PAIRS.put("all", List.of(LoopsAndStreams::allLoop, LoopsAndStreams::allStream));
        PAIRS.put("any", List.of(LoopsAndStreams::anyLoop, LoopsAndStreams::anyStream));
        PAIRS.put("sum", List.of(LoopsAndStreams::sumLoop, LoopsAndStreams::sumStream));
        PAIRS.put("group", List.of(LoopsAndStreams::groupLoop, LoopsAndStreams::groupStream));
    }

    static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    static List<User> three(String role, int logins) {
        return List.of(new User("amy", "eng", true, logins), new User("bo", "ops", false, logins + 2),
            new User("cy", role, true, logins + 1));
    }

    static final User DEE = new User("dee", "eng", true, 1);

    /** Adds dee to a result that can hold her: a list, or eng's list in a map. */
    @SuppressWarnings("unchecked")
    static Object add(Object result) {
        if (result instanceof Map<?, ?> m) ((List<Object>) m.get("eng")).add(DEE);
        else if (result instanceof List<?> l) ((List<Object>) l).add(l.get(0) instanceof String ? "dee" : DEE);
        else return "";
        return result;
    }

    static String run(Function<List<User>, Object> f, List<User> users, boolean thenAdd) {
        try {
            Object r = f.apply(users);
            return String.valueOf(thenAdd ? add(r) : r);
        } catch (RuntimeException e) {
            return e.getClass().getSimpleName();
        }
    }

    static String row(List<User> users, boolean thenAdd) {
        StringJoiner row = new StringJoiner(",\n    ", "{\n    ", "\n  }");
        PAIRS.forEach((op, pair) -> row.add("\"%s\": [\"%s\", \"%s\"]".formatted(op,
            run(pair.get(0), users, thenAdd), run(pair.get(1), users, thenAdd))));
        return row.toString();
    }

    public static void main(String[] args) {
        for (List<User> users : List.of(three("eng", 3), List.<User>of(), three(null, 3))) {
            check(getAdmins(users).equals(getAdminsStream(users)));
            check(allAdmins(users) == allAdminsStream(users));
        }
        System.out.println("{\n  \"three\": " + row(three("eng", 3), false)
            + ",\n  \"none\": " + row(List.of(), false)
            + ",\n  \"norole\": " + row(three(null, 3), false)
            + ",\n  \"huge\": " + row(three("eng", 999_999_999), false)
            + ",\n  \"add\": " + row(three("eng", 3), true) + "\n}");
    }
}

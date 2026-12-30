import java.util.stream.Stream;

public class Endless {
    public static void main(String[] args) {
        Stream.iterate(1, i -> i * 2).sorted()
            .filter(i -> i > 100).findFirst();
    }
}

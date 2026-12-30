import java.util.stream.Stream;

public class Laziness {
    static String log(String stage, String name) {
        System.out.println(stage + " " + name);
        return name;
    }

    public static void main(String[] args) {
        var chain = Stream.of("dee", "bo", "amy", "cy")
            .filter(s -> log("filter", s).length() == 2)
            .map(s -> log("map", s).toUpperCase());

        System.out.println("built");
        System.out.println(chain.findFirst().get());
    }
}

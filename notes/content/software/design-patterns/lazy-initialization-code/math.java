//@ from openjdk/jdk jdk-26-ga src/java.base/share/classes/java/lang/Math.java GPL-2.0-with-classpath-exception
//@ lines 858-860
private static final class RandomNumberGeneratorHolder {
    static final Random randomNumberGenerator = new Random();
}
//@ lines 896-898
public static double random() {
    return RandomNumberGeneratorHolder.randomNumberGenerator.nextDouble();
}

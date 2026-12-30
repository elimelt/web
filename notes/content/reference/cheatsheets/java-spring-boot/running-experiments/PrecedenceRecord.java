package com.example.helloworld;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;

/**
 * Asks Spring Boot for server.port under every combination of the seven
 * places that can set it, with and without the dev profile. Run once without
 * and once with SERVER_PORT=9005, since a JVM can't change its environment.
 */
class PrecedenceRecord {

    static class Empty {
    }

    // From weakest to strongest, as the page has them from bottom to top.
    static final int JAR = 1, JAR_DEV = 2, DIR = 4, DIR_DEV = 8, ENV = 16, JVM = 32, ARG = 64, DEV = 128;

    @Test
    void record() throws IOException {
        int env = System.getenv("SERVER_PORT") == null ? 0 : ENV;
        Path classes = Path.of(Empty.class.getProtectionDomain().getCodeSource().getLocation().getPath());
        List<String> lines = new ArrayList<>();
        for (int set = 0; set < 256; set++) {
            if ((set & ENV) != env) continue;
            String name = "c" + set;
            write(set & JAR, classes.resolve(name + ".properties"), 9001);
            write(set & JAR_DEV, classes.resolve(name + "-dev.properties"), 9002);
            write(set & DIR, Path.of(name + ".properties"), 9003);
            write(set & DIR_DEV, Path.of(name + "-dev.properties"), 9004);
            if ((set & JVM) != 0) System.setProperty("server.port", "9006");
            else System.clearProperty("server.port");
            List<String> args = new ArrayList<>(List.of("--spring.config.name=" + name));
            if ((set & ARG) != 0) args.add("--server.port=9007");
            if ((set & DEV) != 0) args.add("--spring.profiles.active=dev");
            try (var c = new SpringApplicationBuilder(Empty.class).web(WebApplicationType.NONE)
                    .logStartupInfo(false).run(args.toArray(String[]::new))) {
                lines.add(set + " " + c.getEnvironment().getProperty("server.port", "8080"));
            }
        }
        System.clearProperty("server.port");
        Files.write(Path.of("precedence-" + env + ".txt"), lines);
    }

    private static void write(int on, Path file, int port) throws IOException {
        if (on == 0) Files.deleteIfExists(file);
        else Files.writeString(file, "server.port=" + port + "\n");
    }

}

package com.example.helloworld.claims;

import java.util.Map;

import com.example.helloworld.HelloworldApplication;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.springframework.test.context.TestContextManager;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.beans.factory.NoSuchBeanDefinitionException;
import org.springframework.beans.factory.NoUniqueBeanDefinitionException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.context.support.PropertySourcesPlaceholderConfigurer;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Service;
import org.springframework.test.web.servlet.MockMvc;

import javax.sql.DataSource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What starts, what doesn't, and what a test slice holds. */
class StartupClaims {

    static ConfigurableApplicationContext start(Class<?> c, String... args) {
        return new SpringApplicationBuilder(c).web(WebApplicationType.NONE).run(args);
    }

    static ConfigurableApplicationContext withVariable(Class<?> c, String key, String value) {
        var source = new SystemEnvironmentPropertySource("systemEnvironment", Map.of(key, value));
        return new SpringApplicationBuilder(c).web(WebApplicationType.NONE)
            .initializers(x -> x.getEnvironment().getPropertySources().replace("systemEnvironment", source)).run();
    }

    static Throwable fails(Class<?> c, String... args) {
        Throwable t = assertThrows(Exception.class, () -> start(c, args));
        while (t.getCause() != null) t = t.getCause();
        return t;
    }

    @ConfigurationProperties("shop")
    record Shop(String name, @DefaultValue("20") int maxReviews, int plain) {
    }

    record NeedsShop(Shop shop) {
    }

    static class NotEnabled {
        @Bean NeedsShop needs(Shop shop) { return new NeedsShop(shop); }
    }

    @EnableConfigurationProperties(Shop.class)
    static class Enabled extends NotEnabled {
    }

    @Test void configurationProperties() {
        assertInstanceOf(NoSuchBeanDefinitionException.class, fails(NotEnabled.class));
        try (var c = start(Enabled.class)) { assertEquals(new Shop(null, 20, 0), c.getBean(Shop.class)); }
        for (String key : new String[] { "max-reviews", "maxReviews", "max_reviews" })
            try (var c = start(Enabled.class, "--shop." + key + "=7")) { assertEquals(7, c.getBean(Shop.class).maxReviews()); }
        for (String key : new String[] { "SHOP_MAXREVIEWS", "SHOP_MAX_REVIEWS" })
            try (var c = withVariable(Enabled.class, key, "7")) { assertEquals(7, c.getBean(Shop.class).maxReviews()); }
        assertInstanceOf(NumberFormatException.class, fails(Enabled.class, "--shop.max-reviews=many"));
    }

    static class NeedsValue {
        @Bean static PropertySourcesPlaceholderConfigurer resolver() { return new PropertySourcesPlaceholderConfigurer(); }
        @Bean String name(@Value("${shop.name}") String name) { return name; }
    }

    @Test void aMissingValueStopsTheStart() {
        assertTrue(fails(NeedsValue.class).getMessage().contains("shop.name"));
    }

    record Clock(String name) {
    }

    record Watch(Clock clock) {
    }

    static class TwoClocks {
        @Bean Clock fast() { return new Clock("fast"); }
        @Bean Clock slow() { return new Clock("slow"); }
        @Bean Watch watch(Clock wanted) { return new Watch(wanted); }
    }

    static class OnePrimary {
        @Bean @Primary Clock fast() { return new Clock("fast"); }
        @Bean Clock slow() { return new Clock("slow"); }
        @Bean Watch watch(Clock wanted) { return new Watch(wanted); }
        @Bean Watch other(@Qualifier("slow") Clock wanted) { return new Watch(wanted); }
    }

    static class NamedParameter {
        @Bean Clock fast() { return new Clock("fast"); }
        @Bean Clock slow() { return new Clock("slow"); }
        @Bean Watch watch(Clock slow) { return new Watch(slow); }
    }

    static class NoneMarked {
        NoneMarked(Clock clock) { }
        NoneMarked(Clock clock, String name) { }
    }

    @Test void severalConstructorsNoneMarkedNoneEmpty() {
        assertTrue(fails(NoneMarked.class).getMessage().contains("NoneMarked.<init>()"));
    }

    static class Slow {
        int calls;
        @Cacheable("c") public int get() { return ++calls; }
        public int viaThis() { return get(); }
    }

    static class Uncached {
        @Bean Slow slow() { return new Slow(); }
        @Bean ConcurrentMapCacheManager caches() { return new ConcurrentMapCacheManager(); }
    }

    @EnableCaching
    static class Cached extends Uncached {
    }

    @Test void cachingNeedsASwitchAndACallFromOutside() {
        try (var c = start(Uncached.class)) {
            Slow slow = c.getBean(Slow.class);
            assertEquals(1, slow.get());
            assertEquals(2, slow.get());
        }
        try (var c = start(Cached.class)) {
            Slow slow = c.getBean(Slow.class);
            assertEquals(1, slow.get());
            assertEquals(1, slow.get());
            assertEquals(2, slow.viaThis());
            assertEquals(3, slow.viaThis());
        }
    }

    @WebMvcTest(NeedsAService.class)
    static class NoService {
    }

    @Test void aWebTestHoldsNoServices() {
        Throwable t = assertThrows(Exception.class, () -> new TestContextManager(NoService.class).prepareTestInstance(new NoService()));
        while (t.getCause() != null) t = t.getCause();
        assertTrue(t.getMessage().startsWith("No qualifying bean of type"));
    }

    @Test void twoBeansOfOneType() {
        try (var c = start(NamedParameter.class)) { assertEquals("slow", c.getBean(Watch.class).clock().name()); }
        assertInstanceOf(NoUniqueBeanDefinitionException.class, fails(TwoClocks.class));
        try (var c = start(OnePrimary.class)) {
            assertEquals("fast", c.getBean("watch", Watch.class).clock().name());
            assertEquals("slow", c.getBean("other", Watch.class).clock().name());
        }
    }

    @EnableAsync
    @EnableScheduling
    static class Switches {
        @Bean Samples.Part part() { return new Samples.Part(); }
        @Bean Labelled labelled() { return new Labelled(); }
    }

    @Test void asyncAndScheduledNeedASwitch() throws Exception {
        try (var c = start(Switches.class)) {
            String[] thread = new String[1];
            c.getBean(Labelled.class).async(thread);
            Thread.sleep(500);
            assertNotEquals(Thread.currentThread().getName(), thread[0]);
        }
    }

}

@RestController
class NeedsAService {

    NeedsAService(Labelled service) { }

}

/** What a 400 tells the client, and what it tells the log. */
@ExtendWith(OutputCaptureExtension.class)
class ErrorBodies {

    static String missing(String... args) throws Exception {
        try (var c = new SpringApplicationBuilder(HelloworldApplication.class).run(args)) {
            var port = c.getEnvironment().getProperty("local.server.port");
            var http = java.net.http.HttpClient.newHttpClient();
            var get = java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://localhost:" + port + "/c/required")).build();
            var post = java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://localhost:" + port + "/c/checked"))
                .header("Content-Type", "application/json")
                .POST(java.net.http.HttpRequest.BodyPublishers.ofString("{\"stars\": 9}")).build();
            var text = java.net.http.HttpResponse.BodyHandlers.ofString();
            return http.send(get, text).body() + http.send(post, text).body();
        }
    }

    @Test void byDefault(CapturedOutput log) throws Exception {
        String body = missing("--server.port=0");
        assertFalse(body.contains("page") || body.contains("stars"));
        assertTrue(log.getOut().contains("'page' for method parameter type int is not present"));
        assertTrue(log.getOut().contains("rejected value [9]"));
    }

    @Test void whenAsked() throws Exception {
        String body = missing("--server.port=0", "--spring.web.error.include-message=always", "--spring.web.error.include-binding-errors=always");
        assertTrue(body.contains("'page'") && body.contains("\"field\":\"stars\""));
    }

}

@SpringBootTest
class PlainSpringBootTestHasNoMockMvc {

    @Autowired(required = false) MockMvc mvc;

    @Test void none() { assertNull(mvc); }

}

@DataJpaTest(properties = "spring.datasource.url=jdbc:h2:file:/tmp/never-opened")
class DataJpaClaims {

    @Autowired DataSource source;
    @Autowired org.springframework.context.ApplicationContext context;
    @Autowired com.example.helloworld.BookRepository books;

    private void saveOne() throws Exception {
        books.save(new com.example.helloworld.Book());
        assertEquals(1, books.count());
        try (var c = source.getConnection()) { assertTrue(c.getMetaData().getURL().startsWith("jdbc:h2:mem:")); }
        assertEquals(0, context.getBeanNamesForAnnotation(Service.class).length);
    }

    @Test void oneRow() throws Exception { saveOne(); }
    @Test void stillOneRow() throws Exception { saveOne(); }

}

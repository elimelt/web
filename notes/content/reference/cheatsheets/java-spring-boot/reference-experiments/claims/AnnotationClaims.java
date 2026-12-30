package com.example.helloworld.claims;

import java.io.IOException;
import java.util.function.Consumer;

import com.example.helloworld.BookRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What the page says a request gets, asked of a real server. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AnnotationClaims {

    @LocalServerPort int port;
    @Autowired ApplicationContext context;
    @Autowired Labelled labelled;
    @Autowired BookRepository books;
    @Value("${shop.missing:fallback}") String value;

    private final HttpClient http = HttpClient.newHttpClient();

    private String send(String method, String path, String body, Consumer<HttpRequest.Builder> more) throws Exception {
        var publisher = body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body);
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).method(method, publisher);
        more.accept(request);
        var response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
        return response.statusCode() + (response.statusCode() < 300 ? " " + response.body() : "");
    }

    private String get(String path) throws Exception {
        return send("GET", path, null, r -> { });
    }

    private String json(String path, String body) throws Exception {
        return send("POST", path, body, r -> r.header("Content-Type", "application/json"));
    }

    @Test void nothingSent() throws Exception {
        assertEquals("500", get("/c/bare"));
        assertEquals("200 null", get("/c/bareBoxed"));
        assertEquals("400", get("/c/required"));
        assertEquals("200 1", get("/c/default"));
        assertEquals("200 null", get("/c/optional"));
        assertEquals("500", get("/c/optionalInt"));
        assertEquals("200 Optional.empty", get("/c/wrapped"));
    }

    @Test void emptySent() throws Exception {
        assertEquals("400", get("/c/bare?page="));
        assertEquals("200 null", get("/c/bareBoxed?page="));
        assertEquals("400", get("/c/required?page="));
        assertEquals("200 1", get("/c/default?page="));
        assertEquals("200 null", get("/c/optional?page="));
        assertEquals("400", get("/c/optionalInt?page="));
        assertEquals("200 Optional.empty", get("/c/wrapped?page="));
    }

    @Test void wrongTypeIsABadRequestEverywhere() throws Exception {
        for (String p : new String[] { "bare", "bareBoxed", "required", "default", "optional", "optionalInt", "wrapped" })
            assertEquals("400", get("/c/" + p + "?page=x"), p);
    }

    @Test void booleans() throws Exception {
        for (String yes : new String[] { "true", "on", "yes", "1" }) assertEquals("200 true", get("/c/flag?b=" + yes));
        for (String no : new String[] { "false", "off", "no", "0" }) assertEquals("200 false", get("/c/flag?b=" + no));
    }

    @Test void aHeaderIsNotFoundByItsCamelCaseName() throws Exception {
        assertEquals("400", send("GET", "/c/header", null, r -> r.header("Accept-Language", "en")));
    }

    @Test void withoutRequestBodyTheJsonIsNotRead() throws Exception {
        String body = "{\"stars\": 5, \"text\": \"hi\"}";
        assertEquals("200 Boxed[stars=null, text=null]", json("/c/noBodyBoxed", body));
        assertEquals("400", json("/c/noBody", body));
        assertEquals("200 Rated[stars=3, text=q]", json("/c/noBody?stars=3&text=q", body));
    }

    @Test void constraintsNeedValidOnABody() throws Exception {
        assertEquals("200 Rated[stars=9, text=null]", json("/c/unchecked", "{\"stars\": 9}"));
        assertEquals("400", json("/c/checked", "{\"stars\": 9}"));
        assertEquals("400", get("/c/size?size=101"));
    }

    @Test void mapping() throws Exception {
        for (String m : new String[] { "GET", "POST", "PUT", "DELETE", "PATCH" }) assertEquals("200 any", send(m, "/c/any", null, r -> { }));
        assertEquals("200 two", get("/c/first"));
        assertEquals("404", send("POST", "/c/second", null, r -> { }));
        assertEquals("404", get("/c/any/"));
        assertEquals("404", get("/view"));
        assertEquals("500", get("/same"));
        assertEquals("200 Hello", get("/text"));
        assertEquals("200 {\"a\":1}", get("/c/map"));
    }

    @Test void formsAndFilesAreRequestParams() throws Exception {
        assertEquals("200 eli", send("POST", "/c/form", "name=eli", r -> r.header("Content-Type", "application/x-www-form-urlencoded")));
        String file = "--x\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.txt\"\r\n\r\nabc\r\n--x--\r\n";
        assertEquals("200 a.txt 3", send("POST", "/c/file", file, r -> r.header("Content-Type", "multipart/form-data; boundary=x")));
    }

    @Test void aCheckedExceptionCommits() {
        long before = books.count();
        assertThrows(IllegalStateException.class, () -> labelled.saveAndThrow(books, new IllegalStateException()));
        assertEquals(before, books.count());
        assertThrows(IOException.class, () -> labelled.saveAndThrow(books, new IOException()));
        assertEquals(before + 1, books.count());
        assertThrows(IOException.class, () -> labelled.saveAndUndo(books, new IOException()));
        assertEquals(before + 1, books.count());
    }

    @Test void statuses() throws Exception {
        assertEquals("404", get("/stray"));
        assertEquals("405", get("/c/checked"));
        assertEquals("406", send("GET", "/c/xml", null, r -> r.header("Accept", "application/json")));
        assertEquals("415", send("POST", "/c/checked", "{\"stars\": 5}", r -> { }));
        assertEquals("400", json("/c/checked", "{\"stars\":"));
        assertEquals("500", get("/c/unhandled"));
        assertEquals("409", get("/c/taken"));
        assertEquals("410", get("/c/gone"));
    }

    @Test void beans() {
        assertSame(context.getBean(Samples.Part.class), context.getBean(Samples.Whole.class).part());
        assertNotSame(context.getBean(Samples.Part2.class), context.getBean(Samples.Whole2.class).part());
        assertEquals("()", context.getBean(TwoConstructors.class).used);
        assertEquals("(part)", context.getBean(TwoConstructorsMarked.class).used);
        assertNull(new Labelled().part);
        assertEquals("fallback", value);
    }

    @Test void proxies() throws Exception {
        assertTrue(labelled.transactional());
        assertFalse(labelled.viaThis());
        assertFalse(labelled.viaHidden());
        String[] thread = new String[1];
        labelled.async(thread);
        assertEquals(Thread.currentThread().getName(), thread[0]);
        Thread.sleep(300);
        assertEquals(0, labelled.ticks);
    }

}

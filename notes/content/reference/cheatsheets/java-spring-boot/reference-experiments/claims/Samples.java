package com.example.helloworld.claims;

import com.example.helloworld.Book;
import com.example.helloworld.BookRepository;
import java.util.Map;
import java.util.Optional;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Controller;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MultipartFile;

/** One small thing for each claim that AnnotationClaims checks. */
class Samples {

    record Rated(@Max(5) int stars, String text) {
    }

    record Boxed(Integer stars, String text) {
    }

    static class Part {
    }

    record Whole(Part part) {
    }

    static class Part2 {
    }

    record Whole2(Part2 part) {
    }

}

@RestController
@RequestMapping("/c")
class Handlers {

    // ---- what arrives when the parameter doesn't
    @GetMapping("/bare") String bare(int page) { return "" + page; }
    @GetMapping("/bareBoxed") String bareBoxed(Integer page) { return "" + page; }
    @GetMapping("/required") String required(@RequestParam int page) { return "" + page; }
    @GetMapping("/default") String def(@RequestParam(defaultValue = "1") int page) { return "" + page; }
    @GetMapping("/optional") String optional(@RequestParam(required = false) Integer page) { return "" + page; }
    @GetMapping("/optionalInt") String optionalInt(@RequestParam(required = false) int page) { return "" + page; }
    @GetMapping("/wrapped") String wrapped(@RequestParam Optional<Integer> page) { return "" + page; }
    @GetMapping("/flag") String flag(@RequestParam boolean b) { return "" + b; }
    @GetMapping("/header") String header(@RequestHeader String acceptLanguage) { return acceptLanguage; }

    // ---- bodies
    @PostMapping("/noBody") String noBody(Samples.Rated r) { return "" + r; }
    @PostMapping("/noBodyBoxed") String noBodyBoxed(Samples.Boxed r) { return "" + r; }
    @PostMapping("/unchecked") String unchecked(@RequestBody Samples.Rated r) { return "" + r; }
    @PostMapping("/checked") String checked(@Valid @RequestBody Samples.Rated r) { return "" + r; }
    @GetMapping("/size") String size(@RequestParam @Max(100) int size) { return "" + size; }

    // ---- mapping
    @RequestMapping("/any") String any() { return "any"; }
    @GetMapping("/first") @PostMapping("/second") String two() { return "two"; }
    @GetMapping(value = "/xml", produces = "application/xml") String xml() { return "<a/>"; }
    @GetMapping("/map") Map<String, Integer> map() { return Map.of("a", 1); }
    @GetMapping("/unhandled") String unhandled() { throw new IllegalStateException(); }
    @PostMapping("/form") String form(@RequestParam String name) { return name; }
    @PostMapping("/file") String file(@RequestParam MultipartFile file) { return file.getOriginalFilename() + " " + file.getSize(); }
    @GetMapping("/taken") String taken() { throw new Taken(); }
    @GetMapping("/gone") String gone() { throw new Gone(); }

    @ResponseStatus(HttpStatus.CONFLICT)
    static class Taken extends RuntimeException {
    }

    static class Gone extends RuntimeException {
    }

}

@Controller
class Views {

    @GetMapping("/view") String view() { return "Hello"; }
    @GetMapping("/same") String same() { return "same"; }
    @GetMapping("/text") @ResponseBody String text() { return "Hello"; }

}

@RestControllerAdvice
class Advice {

    @ExceptionHandler
    @ResponseStatus(HttpStatus.GONE)
    String gone(Handlers.Gone e) {
        return "handled";
    }

}

@Configuration
class Full {

    @Bean Samples.Part part() { return new Samples.Part(); }
    @Bean Samples.Whole whole() { return new Samples.Whole(part()); }

}

@Component
class Lite {

    @Bean Samples.Part2 part2() { return new Samples.Part2(); }
    @Bean Samples.Whole2 whole2() { return new Samples.Whole2(part2()); }

}

@Service
class Labelled {

    @Autowired Samples.Part part;
    int ticks;

    static boolean open() { return TransactionSynchronizationManager.isActualTransactionActive(); }

    @Transactional boolean transactional() { return open(); }
    boolean viaThis() { return transactional(); }
    @Transactional private boolean hidden() { return open(); }
    boolean viaHidden() { return hidden(); }
    @Transactional void saveAndThrow(BookRepository books, Exception e) throws Exception { books.save(new Book()); throw e; }
    @Transactional(rollbackFor = Exception.class) void saveAndUndo(BookRepository books, Exception e) throws Exception { books.save(new Book()); throw e; }
    @Async void async(String[] thread) { thread[0] = Thread.currentThread().getName(); }
    @Scheduled(fixedRate = 20) void tick() { ticks++; }

}

@Service
class TwoConstructors {

    final String used;

    TwoConstructors() { used = "()"; }
    TwoConstructors(Samples.Part part) { used = "(part)"; }

}

@Service
class TwoConstructorsMarked {

    final String used;

    TwoConstructorsMarked() { used = "()"; }
    @Autowired TwoConstructorsMarked(Samples.Part part) { used = "(part)"; }

}

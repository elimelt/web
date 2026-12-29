package com.example.stray;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** In a package beside the main class's, not under it. */
@RestController
class StrayController {

    @GetMapping("/stray")
    String stray() {
        return "found";
    }

}

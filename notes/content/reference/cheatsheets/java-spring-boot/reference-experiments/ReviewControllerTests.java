package com.example.helloworld;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(ReviewController.class)
class ReviewControllerTests {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    ReviewService reviews;

    ResultActions send(int stars) throws Exception {
        return mvc.perform(post("/books/7/reviews?notify=1")
            .header("Accept-Language", "en")
            .cookie(new Cookie("user", "eli"))
            .contentType(APPLICATION_JSON)
            .content("""
                {"stars": %d, "text": "Good"}
                """.formatted(stars)));
    }

    @Test
    void fiveStarsIsCreated() throws Exception {
        send(5)
            .andExpect(status().isCreated());
    }

    @Test
    void sixStarsIsABadRequest() throws Exception {
        send(6)
            .andExpect(status().isBadRequest());
    }

}

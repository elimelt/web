package com.example.helloworld;

import java.util.concurrent.atomic.AtomicLong;

import org.springframework.stereotype.Service;

@Service
class ReviewService {

    private final AtomicLong nextId = new AtomicLong(1);

    Review add(long bookId, String user, String language, NewReview review, boolean notify) {
        return new Review(nextId.getAndIncrement(), bookId, user, language, review.stars(), review.text());
    }

}

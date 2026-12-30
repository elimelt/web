package com.example.helloworld;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("shop")
record ShopProperties(
        String name,
        @DefaultValue("20") int maxReviews) {
}

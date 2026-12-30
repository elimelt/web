package com.example.helloworld;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

record NewReview(
        @Min(1) @Max(5) int stars,
        @NotBlank String text) {
}

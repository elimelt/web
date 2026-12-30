// Sums many linked lists, K of them at a time, and checks the result
// against walking them one after another.
// Build and run: gcc -O2 -Wall -Wextra interleave.c -o interleave && ./interleave
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct node { struct node *next; long value; } node;

#ifndef K
#define K 10
#endif

// adds list i to sum[i], for n lists, K at a time
void sum_lists(node **head, long *sum, int n) {
    node *at[K] = {0};
    int id[K] = {0}, live = K, next = 0;
    while (live > 0)
        for (int j = 0; j < live; j++) {
            if (at[j]) {
                sum[id[j]] += at[j]->value;
                at[j] = at[j]->next;
            } else if (next < n) {
                // start the next list
                id[j] = next;
                at[j] = head[next++];
            } else {
                // none left
                live--;
                at[j] = at[live];
                id[j] = id[live];
            }
        }
}

static void one_by_one(node **head, long *sum, int n) {
    for (int i = 0; i < n; i++)
        for (node *p = head[i]; p; p = p->next) sum[i] += p->value;
}

static int same(int n, int longest) {
    node **head = calloc((size_t)n + 1, sizeof *head);
    long *a = calloc((size_t)n + 1, sizeof *a), *b = calloc((size_t)n + 1, sizeof *b);
    for (int i = 0; i < n; i++)
        for (int len = longest ? rand() % (longest + 1) : 0; len > 0; len--) {
            node *p = malloc(sizeof *p);
            *p = (node){ head[i], rand() % 1000 - 500 };
            head[i] = p;
        }
    sum_lists(head, a, n);
    one_by_one(head, b, n);
    int ok = memcmp(a, b, (size_t)n * sizeof *a) == 0;
    for (int i = 0; i < n; i++)
        while (head[i]) { node *p = head[i]; head[i] = p->next; free(p); }
    free(head); free(a); free(b);
    return ok;
}

int main(void) {
    int tried = 0;
    srand(1);
    // No lists, fewer than K, exactly K, many; empty, short and long ones.
    for (int n = 0; n <= 3 * K; n++)
        for (int longest = 0; longest <= 40; longest += 4, tried++)
            if (!same(n, longest)) return printf("differs: %d lists of up to %d\n", n, longest), 1;
    if (!same(5000, 60)) return puts("differs: 5000 lists"), 1;
    printf("K=%d: %d sets of lists, same sums\n", K, tried + 1);
    return 0;
}

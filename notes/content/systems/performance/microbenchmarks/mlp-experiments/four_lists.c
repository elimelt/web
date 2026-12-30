// Four linked lists walked in one loop. check.sh compiles it and counts the loads.
#include <stddef.h>

typedef struct node { struct node *next; char pad[56]; } node;

node *four(node *a, node *b, node *c, node *d, size_t steps) {
    while (steps--) {
        a = a->next;
        b = b->next;
        c = c->next;
        d = d->next;
    }
    return a < b ? (c < d ? a : c) : (c < d ? b : d);
}

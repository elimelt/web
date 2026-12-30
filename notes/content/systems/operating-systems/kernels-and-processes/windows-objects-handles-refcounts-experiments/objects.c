// The object manager's two counts, as Microsoft's driver documentation
// describes them, in a model small enough to print. It leaves out locks,
// handle tables and access checks. Nothing here is Windows code.
//
//   cc -O1 -Wall -o /tmp/objects objects.c && /tmp/objects > objects.txt
//
// main() plays all 90 orders in which program A, program B and a driver can
// take and release an event called Ready, with and without a counted pointer
// and a permanent event. The figure's test compares its own model with that.

#include <stdio.h>
#include <string.h>

typedef struct {
    const char *name;
    int handles, refs, permanent, freed;
} Object;

static Object objects[2];
static int made, make_permanent;

static Object *find(const char *name) {
    for (int i = 0; i < made; i++)
        if (objects[i].name && !strcmp(objects[i].name, name))
            return &objects[i];
    return NULL;
}

static Object *new_object(const char *name) {
    Object *o = &objects[made++];
    *o = (Object){ .name = name, .permanent = make_permanent };
    o->refs = make_permanent; // the object manager's own reference
    return o;
}

static void remove_name(Object *o) { o->name = NULL; }
static void free_object(Object *o) { o->freed = 1; }

// CreateEvent
Object *create(const char *name) {
    Object *o = find(name);
    if (!o)
        o = new_object(name);
    o->handles++;
    o->refs++;
    return o;
}

// ObReferenceObject
void reference(Object *o) { o->refs++; }

// ObDereferenceObject
void dereference(Object *o) {
    if (--o->refs == 0)
        free_object(o);
}

// CloseHandle
void close_handle(Object *o) {
    if (--o->handles == 0 && !o->permanent)
        remove_name(o);
    dereference(o);
}

// One order of the six calls; "Aa" is A's create and close, "Kk" the driver.
static void play(const char *order, int counted) {
    Object *a = NULL, *b = NULL, *k = NULL;
    made = 0;
    printf("%s %d %d", order, counted, make_permanent);
    for (const char *c = order; *c; c++) {
        switch (*c) {
        case 'A': a = create("Ready"); break;
        case 'B': b = create("Ready"); break;
        case 'a': close_handle(a); a = NULL; break;
        case 'b': close_handle(b); b = NULL; break;
        case 'K': // ObReferenceObjectByHandle, through A's handle
            k = a;
            if (k && counted) reference(k);
            break;
        case 'k':
            if (k && counted) dereference(k);
            k = NULL;
        }
        printf(" ");
        for (int i = 0; i < made; i++)
            printf("%s%d,%d,%d,%d", i ? "/" : "", objects[i].handles, objects[i].refs, objects[i].name != NULL, objects[i].freed);
        printf(k && k->freed ? "!" : k ? "+" : "-");
    }
    printf("\n");
}

static void orders(char *so_far, int n) {
    if (n == 6) {
        for (int counted = 0; counted < 2; counted++)
            for (make_permanent = 0; make_permanent < 2; make_permanent++)
                play(so_far, counted);
        return;
    }
    for (const char *c = "AaBbKk"; *c; c++) {
        if (strchr(so_far, *c)) continue;
        if (*c >= 'a' && !strchr(so_far, *c - 32)) continue;
        so_far[n] = *c;
        orders(so_far, n + 1);
        so_far[n] = 0;
    }
}

int main(void) {
    char so_far[7] = "";
    orders(so_far, 0);
}

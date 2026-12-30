// private to this file
static int step = 2;
// other files may use it; starts at 0
int total;

int bump(void) {
    // one copy, starts at 0
    static int calls;
    total += step;
    return ++calls;
}

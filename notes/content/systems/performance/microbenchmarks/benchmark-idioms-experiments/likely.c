// The same test with both hints. GCC puts the expected path directly behind the test.
#define likely(x) __builtin_expect(!!(x), 1)
#define unlikely(x) __builtin_expect(!!(x), 0)
void good(void), bad(void);
void expect_ok(int ok) { if (likely(ok)) good(); else bad(); }
void expect_not(int ok) { if (unlikely(ok)) good(); else bad(); }

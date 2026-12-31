//@ from nginx/nginx release-1.29.8 src/core/ngx_buf.h BSD-2-Clause
//@ lines 148-150
#define ngx_free_chain(pool, cl)                                             \
    (cl)->next = (pool)->chain;                                              \
    (pool)->chain = (cl)

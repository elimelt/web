//@ from nginx/nginx release-1.29.8 src/core/ngx_buf.c BSD-2-Clause
//@ lines 47-65
ngx_chain_t *
ngx_alloc_chain_link(ngx_pool_t *pool)
{
    ngx_chain_t  *cl;

    cl = pool->chain;
//@ drop 53-53 comments
    if (cl) {
        pool->chain = cl->next;
        return cl;
    }
//@ drop 58-58 comments
    cl = ngx_palloc(pool, sizeof(ngx_chain_t));
    if (cl == NULL) {
        return NULL;
    }

    return cl;
}
